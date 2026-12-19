#!/usr/bin/env python3
"""Build the separate editable NovaBite workbook using the bundled Artifact Tool.

The archived workbook and its generator remain unchanged. A temporary builder
authors the two new formulas; the packager preserves every other native part.
"""
from argparse import ArgumentParser
from copy import copy
from hashlib import sha1, sha256
from pathlib import Path
import os
import re
from subprocess import run
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape
from zipfile import ZipFile

SOURCE_SHA = '0e8d84ba2086aae1d021fd0cef9356a2338e28a6dac8b54866aaddfedd2a36a1'
PART = 'xl/worksheets/sheet5.xml'
NS = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
CELLS = ('D36', 'E36')
BUILDER_BLOB = '1d2992ffd1eedc716afa3c87433c57b5c3a8f1ea'
ARCHIVED_FORMULA_LINE = " fx(nw,a+'36','=IF(COUNT('+a+'30:'+a+'34)=5,SUM('+a+'30:'+a+'32)-SUM('+a+'33:'+a+'34),\"Input needed\")');"
GUARDED_FORMULA_LINE = " fx(nw,a+'36','=IF(AND(COUNT('+a+'30:'+a+'34)=5,COUNTIF('+a+'33:'+a+'34,\"<0\")=0),SUM('+a+'30:'+a+'32)-SUM('+a+'33:'+a+'34),\"Input needed\")');"
EDITABLE_NAME = 'NovaBite_FDD_Editable_Input_Sign_Checks.xlsx'


def formula_xml(payload, address):
    matches = ET.fromstring(payload).findall(f".//x:c[@r='{address}']", NS)
    assert len(matches) == 1, address
    node = matches[0]
    return node.findtext('x:f', namespaces=NS), node.findtext('x:v', namespaces=NS), node.attrib


def source_part(archive):
    names = ET.fromstring(archive.read('xl/workbook.xml')).findall('x:sheets/x:sheet', NS)
    assert names[4].attrib['name'] == '04_NWC'
    rid = names[4].attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
    relationships = ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))
    target, = (r.attrib['Target'] for r in relationships if r.attrib['Id'] == rid)
    assert (target.lstrip('/') if target.startswith('/') else 'xl/'+target) == PART
    return archive.read(PART)


def replace_formula(payload, address, new):
    pattern = rb'<x:c\b[^>]*\br="' + address.encode() + rb'"[^>]*>.*?</x:c>'
    def replace_cell(match):
        block, n = re.subn(rb'(<x:f(?:\s[^>]*)?>).*?(</x:f>)',
                           lambda m: m[1]+escape(new).encode()+m[2], match[0], flags=re.S)
        assert n == 1, address
        return block
    replaced, n = re.subn(pattern, replace_cell, payload, flags=re.S)
    assert n == 1, address
    return replaced


def package(native_template, authored_xlsx, new_version):
    assert sha256(native_template.read_bytes()).hexdigest() == SOURCE_SHA

    with ZipFile(native_template) as native, ZipFile(authored_xlsx) as generated:
        old_sheet, new_sheet = source_part(native), source_part(generated)
        packaged = old_sheet
        for address in CELLS:
            col = address[0]
            old, value, attrs = formula_xml(old_sheet, address)
            authored, saved, srcattrs = formula_xml(new_sheet, address)
            assert old == f'IF(COUNT({col}30:{col}34)=5,SUM({col}30:{col}32)-SUM({col}33:{col}34),"Input needed")'
            assert authored == (f'IF(AND(COUNT({col}30:{col}34)=5,COUNTIF({col}33:{col}34,"<0")=0),'
                                f'SUM({col}30:{col}32)-SUM({col}33:{col}34),"Input needed")')
            assert (value, attrs) == (saved, srcattrs)
            packaged = replace_formula(packaged, address, authored)
            assert formula_xml(packaged, address) == (authored, value, attrs)

        restored = packaged
        for address in CELLS:
            restored = replace_formula(restored, address, formula_xml(old_sheet, address)[0])
        assert restored == old_sheet, 'non-formula content changed'
        with ZipFile(new_version,'x') as out:
            out.comment = native.comment
            for info in native.infolist():
                out.writestr(copy(info), packaged if info.filename == PART else native.read(info))
        with ZipFile(new_version) as saved:
            assert saved.namelist() == native.namelist()
            assert [n for n in saved.namelist() if saved.read(n) != native.read(n)] == [PART]
    print(sha256(new_version.read_bytes()).hexdigest(), new_version)


def main():
    p = ArgumentParser(description=__doc__)
    p.add_argument('--output', type=Path, required=True, help='new workbook path (must not exist)')
    a = p.parse_args()
    destination = a.output.resolve()
    if destination.exists() or destination.name != EDITABLE_NAME:
        p.error(f'use an unused output named {EDITABLE_NAME}')

    case = Path(__file__).resolve().parent
    native = case/'NovaBite_FDD.xlsx'
    source = (case/'build_novabite_fdd.mjs').read_bytes()
    blob = sha1(f'blob {len(source)}\0'.encode() + source).hexdigest()
    if blob != BUILDER_BLOB or sha256(native.read_bytes()).hexdigest() != SOURCE_SHA:
        p.error('the historical workbook or its checked-in generator does not match the pinned reference')
    text = source.decode('utf-8')
    if text.count(ARCHIVED_FORMULA_LINE) != 1:
        p.error('the two-column historical NWC formula declaration did not match')
    node = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE')
    modules = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE_MODULES')
    if not node or not modules:
        p.error('set CODEX_PRIMARY_RUNTIME_NODE and CODEX_PRIMARY_RUNTIME_NODE_MODULES for the bundled Artifact Tool')
    with TemporaryDirectory(prefix='nova-editable-input-signs-') as work:
        temp = Path(work)
        (temp/'node_modules').symlink_to(Path(modules).resolve(), target_is_directory=True)
        builder = temp/'build.mjs'
        builder.write_text(text.replace(ARCHIVED_FORMULA_LINE, GUARDED_FORMULA_LINE),encoding='utf-8')
        run([node, str(builder), str(temp/'export')],cwd=temp,check=True)
        package(native,temp/'export/NovaBite_FDD.xlsx',destination)


if __name__ == '__main__':
    main()
