#!/usr/bin/env python3
"""Build the separate editable NovaBite workbook using the bundled Artifact Tool.

The archived workbook and its generator remain unchanged. A temporary builder
authors the NWC, cash/debt, QoE, closing and valuation checks.
The packager preserves all other native content and canonical cached values.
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
CELLS = ('D36', 'E36', 'D37', 'E37')
LEDGER_PART = 'xl/worksheets/sheet3.xml'
LEDGER_READINESS_CELLS = ('F63',)
ARCHIVED_LEDGER_READINESS = ('IF(AND(MIN(F30:Q30)=21,MAX(S9:S29)<=0.000001,'
                             'MAX(MAX(F31:Q31),-MIN(F31:Q31))<=0.000001),"Ready","Input needed")')
# Match the existing journal QA tolerance (strictly below VND 1,000 in VND bn).
# Use the owning ledger check, never the downstream QA tab. Keep errors visible there.
GUARDED_LEDGER_READINESS = ('IF(IFERROR(AND(MIN(F30:Q30)=21,MAX(S9:S29)<=0.000001,'
                             'MAX(MAX(F31:Q31),-MIN(F31:Q31))<=0.000001,'
                             'COUNTBLANK(F62)=0,TYPE(F62)=1,F62>=0,F62<0.000001),FALSE),'
                             '"Ready","Input needed")')
QOE_PART = 'xl/worksheets/sheet4.xml'
QOE_CELLS = tuple(f'H{r}' for r in range(15, 20))
DEBT_PART = 'xl/worksheets/sheet6.xml'
DEBT_CELLS = tuple(f'{col}{row}' for row in (16, 17, 18, 20) for col in ('D', 'E'))
CLOSING_PART = 'xl/worksheets/sheet7.xml'
# The C15 declaration in the builder also authors D15.
CLOSING_DECLARATIONS = ('F6', 'F7', 'C11', 'D25', 'C15')
CLOSING_CELLS = CLOSING_DECLARATIONS + ('D15',)
MULTIPLE_NOT_MEANINGFUL = 'Multiple not meaningful'
# Reviewed measurement_date for all ten rows of synthetic_closing_evidence.csv.
CLOSING_SOURCE_CUTOFF = (2026, 1, 31)
BUILDER_BLOB = '1d2992ffd1eedc716afa3c87433c57b5c3a8f1ea'
ARCHIVED_FORMULA_LINE = " fx(nw,a+'36','=IF(COUNT('+a+'30:'+a+'34)=5,SUM('+a+'30:'+a+'32)-SUM('+a+'33:'+a+'34),\"Input needed\")');"
# Amounts stay numeric; eligible inventory, AP and accruals are magnitudes.
GUARDED_FORMULA_LINE = """ fx(nw,a+'36','=IF(AND(COUNTBLANK('+a+'30:'+a+'34)=0,'+[30,31,32,33,34].map(r=>'TYPE('+a+r+')=1').join(',')+'),IF(AND('+a+'31>=0,'+a+'33>=0,'+a+'34>=0),SUM('+a+'30:'+a+'32)-SUM('+a+'33:'+a+'34),"Input needed"),"Input needed")');"""
ARCHIVED_PEG_FORMULA_LINE = """ fx(nw,a+'37','=IF(COUNT($D$25)=1,$D$25,"Input needed")');"""
GUARDED_PEG_FORMULA_LINE = """ fx(nw,a+'37','=IF(AND(COUNTBLANK($D$25)=0,TYPE($D$25)=1),$D$25,"Input needed")');"""
ARCHIVED_QOE_TEST = "COUNT(E'+r+')=1,LEN(F'+r+')>0"
GUARDED_QOE_TEST = """COUNTBLANK(E'+r+')=0,TYPE(E'+r+')=1,OR(TRIM(D'+r+')="SELLER",TRIM(D'+r+')="STANDALONE"),ISTEXT(F'+r+'),LEFT(UPPER(TRIM(F'+r+')),4)="SIM-",LEN(TRIM(F'+r+'))>4"""
ARCHIVED_QOE_EXCLUSION = "D'+r+'=\"BUYER SYNERGY\""
# Fixed synthetic Q-05 buyer procurement savings never enter standalone EBITDA.
GUARDED_QOE_EXCLUSION = """OR(ROW()=19,TRIM(B'+r+')="Q-05",TRIM(F'+r+')="SIM-Q05-SYNERGY",TRIM(D'+r+')="BUYER SYNERGY")"""
CLOSING_ID_COUNT = ("AND(MIN('04_NWC'!H30:H34,'05_NetDebt'!H9:H13)=1,"
                    "MAX('04_NWC'!H30:H34,'05_NetDebt'!H9:H13)=1)")
CLOSING_ROW_IDS = {
    '04_NWC': ('B30', ('NWC-AR', 'NWC-INV', 'NWC-PRE', 'NWC-AP', 'NWC-ACR')),
    '05_NetDebt': ('B9', ('ND-CASH', 'ND-REST', 'ND-DEBT', 'ND-CAPX', 'FEE-SLR')),
}
EDITABLE_NAME = 'NovaBite_FDD_Editable_Input_Sign_Checks.xlsx'


def formula_xml(payload, address):
    matches = ET.fromstring(payload).findall(f".//x:c[@r='{address}']", NS)
    assert len(matches) == 1, address
    node = matches[0]
    return node.findtext('x:f', namespaces=NS), node.findtext('x:v', namespaces=NS), node.attrib


def source_part(archive, sheet_name, part):
    names = ET.fromstring(archive.read('xl/workbook.xml')).findall('x:sheets/x:sheet', NS)
    name, = (s for s in names if s.attrib['name'] == sheet_name)
    rid = name.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
    relationships = ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))
    target, = (r.attrib['Target'] for r in relationships if r.attrib['Id'] == rid)
    assert (target.lstrip('/') if target.startswith('/') else 'xl/'+target) == part
    return archive.read(part)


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


ARCHIVED_FUNDING_LINE = """ for(const [rr,ss] of [[17,11],[18,12],[20,13]])fx(nd,a+rr,'=IF(AND(COUNT('+a+ss+')=1,'+a+ss+'>=0),'+a+ss+',"Input needed")');"""
GUARDED_FUNDING_LINE = """ for(const [rr,ss] of [[17,11],[18,12],[20,13]])fx(nd,a+rr,'=IF(ISNUMBER('+a+ss+'),IF('+a+ss+'>=0,'+a+ss+',"Input needed"),"Input needed")');"""
ARCHIVED_CASH_LINE = """ fx(nd,a+'16','=IF(AND(COUNT('+a+'9:'+a+'10)=2,'+a+'10>=0,'+a+'9>='+a+'10),'+a+'9-'+a+'10,"Input needed")');"""
GUARDED_CASH_LINE = """ fx(nd,a+'16','=IF(AND(ISNUMBER('+a+'9),ISNUMBER('+a+'10)),IF(AND('+a+'10>=0,'+a+'9>='+a+'10),'+a+'9-'+a+'10,"Input needed"),"Input needed")');"""


def close_debt_formula(address, guard):
    assert address in DEBT_CELLS
    col, row = address[0], int(address[1:])
    if row == 16:
        gross, restricted = f'{col}9', f'{col}10'
        within = f'{restricted}>=0,{gross}>={restricted}'
        if guard:
            return (f'IF(AND(ISNUMBER({gross}),ISNUMBER({restricted})),'
                    f'IF(AND({within}),{gross}-{restricted},"Input needed"),"Input needed")')
        return f'IF(AND(COUNT({gross}:{restricted})=2,{within}),{gross}-{restricted},"Input needed")'
    source = col + str({17: 11, 18: 12, 20: 13}[row])
    if not guard:
        return f'IF(AND(COUNT({source})=1,{source}>=0),{source},"Input needed")'
    return f'IF(ISNUMBER({source}),IF({source}>=0,{source},"Input needed"),"Input needed")'


def ledger_readiness(a, guard):
    assert a in LEDGER_READINESS_CELLS
    return GUARDED_LEDGER_READINESS if guard else ARCHIVED_LEDGER_READINESS


def historical_nwc(a):
    if a in ('D37', 'E37'):
        return 'IF(COUNT($D$25)=1,$D$25,"Input needed")'
    col = a[0]
    return f'IF(COUNT({col}30:{col}34)=5,SUM({col}30:{col}32)-SUM({col}33:{col}34),"Input needed")'


def guarded_nwc(a):
    if a in ('D37', 'E37'):
        return 'IF(AND(COUNTBLANK($D$25)=0,TYPE($D$25)=1),$D$25,"Input needed")'
    col = a[0]
    typed = ','.join(f'TYPE({col}{row})=1' for row in range(30, 35))
    return (f'IF(AND(COUNTBLANK({col}30:{col}34)=0,{typed}),'
            f'IF(AND({col}31>=0,{col}33>=0,{col}34>=0),SUM({col}30:{col}32)-'
            f'SUM({col}33:{col}34),"Input needed"),"Input needed")')


def qoe_formula(a, guard):
    row = a[1:]
    amount = f'COUNT(E{row})=1'
    proof = f'LEN(F{row})>0'
    excluded = f'D{row}="BUYER SYNERGY"'
    if guard:
        amount = f'COUNTBLANK(E{row})=0,TYPE(E{row})=1'
        proof = (f'OR(TRIM(D{row})="SELLER",TRIM(D{row})="STANDALONE"),ISTEXT(F{row}),'
                 f'LEFT(UPPER(TRIM(F{row})),4)="SIM-",LEN(TRIM(F{row}))>4')
        excluded = (f'OR(ROW()=19,TRIM(B{row})="Q-05",TRIM(F{row})="SIM-Q05-SYNERGY",'
                    f'TRIM(D{row})="BUYER SYNERGY")')
    return (f'IF({excluded},0,IF(G{row}="ACCEPTED",'
            f'IF(AND({amount},{proof}),E{row},"Input needed"),'
            f'IF(OR(G{row}="OPEN",G{row}="EXCLUDED"),0,"Input needed")))')


def closing_formula(address, guard):
    if address in ('C15', 'D15'):
        valid_ev = 'ISNUMBER($C$8)' if guard else 'COUNT($C$8)=1'
        return f'IF(AND({valid_ev},$C$8>=0),$C$8,"Input needed")'
    if address == 'C11':
        if not guard:
            return 'IF(AND(COUNT(C9:C10)=2,C9>0),C9*C10,"Input needed")'
        case = f'IF(C10>0,C9*C10,"{MULTIPLE_NOT_MEANINGFUL}")'
        return (f'IF(AND(COUNTBLANK(C9)=0,TYPE(C9)=1),'
                f'IF(AND(COUNT(C10)=1,C9>0),{case},"Input needed"),"Input needed")')
    if address == 'D25':
        fallback = '"Input needed"'
        if guard:
            fallback = (f'IF(AND(COUNT(D23,D15)=2,$C$11="{MULTIPLE_NOT_MEANINGFUL}"),'
                        '$C$11,"Input needed")')
        return f'IF(COUNT(D23,D15,$C$11)=3,D23+($C$11-D15),{fallback})'
    if address == 'F6':
        if not guard:
            return 'IF(AND(COUNT(C6:D6)=2,C6=D6),"Aligned","MISMATCH")'
        date = 'DATE(' + ','.join(map(str, CLOSING_SOURCE_CUTOFF)) + ')'
        return (f'IF(AND(ISNUMBER(C6),ISNUMBER(D6),C6=D6),'
                f'IF(C6={date},"Aligned","SOURCE DATE MISMATCH"),"MISMATCH")')
    assert address == 'F7'
    mapped = ','.join(
        f"'{sheet}'!{first[0]}{int(first[1:])+i}" + f'="{key}"'
        for sheet, (first, keys) in CLOSING_ROW_IDS.items()
        for i, key in enumerate(keys)
    )
    success = f'IF(AND({mapped}),"Unique IDs","ROW MISMATCH")' if guard else '"Unique IDs"'
    return f'IF({CLOSING_ID_COUNT},{success},"MISMATCH")'


def package(native_template, authored_xlsx, new_version):
    assert sha256(native_template.read_bytes()).hexdigest() == SOURCE_SHA
    specs = [
        (LEDGER_PART, '02_TB_GL', LEDGER_READINESS_CELLS, lambda a: ledger_readiness(a, False),
         lambda a: ledger_readiness(a, True)),
        (PART, '04_NWC', CELLS, historical_nwc, guarded_nwc),
        (QOE_PART, '03_QoE', QOE_CELLS, lambda a: qoe_formula(a, False), lambda a: qoe_formula(a, True)),
        (DEBT_PART, '05_NetDebt', DEBT_CELLS, lambda a: close_debt_formula(a, False),
         lambda a: close_debt_formula(a, True)),
        (CLOSING_PART, '06_Closing', CLOSING_CELLS, lambda a: closing_formula(a, False),
         lambda a: closing_formula(a, True)),
    ]
    changed_parts = {}
    with ZipFile(native_template) as native, ZipFile(authored_xlsx) as generated:
        for part, name, cells, historical, guarded in specs:
            old_sheet = source_part(native, name, part)
            new_sheet = source_part(generated, name, part)
            packaged = old_sheet
            for address in cells:
                old, value, attrs = formula_xml(old_sheet, address)
                authored, saved, srcattrs = formula_xml(new_sheet, address)
                assert old == historical(address), address
                assert authored == guarded(address), address
                assert (value, attrs) == (saved, srcattrs), address
                packaged = replace_formula(packaged, address, authored)
                assert formula_xml(packaged, address) == (authored, value, attrs)
            restored = packaged
            for address in cells:
                restored = replace_formula(restored, address, historical(address))
            assert restored == old_sheet, f'{name}: non-formula content changed'
            changed_parts[part] = packaged

        with ZipFile(new_version,'x') as out:
            out.comment = native.comment
            for info in native.infolist():
                payload = changed_parts[info.filename] if info.filename in changed_parts else native.read(info)
                out.writestr(copy(info), payload)
        with ZipFile(new_version) as saved:
            assert saved.namelist() == native.namelist()
            assert {n for n in saved.namelist() if saved.read(n) != native.read(n)} == set(changed_parts)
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
    if text.count(ARCHIVED_PEG_FORMULA_LINE) != 1:
        p.error('the two-column historical NWC peg declaration did not match')
    if text.count(ARCHIVED_QOE_TEST) != 1 or text.count(ARCHIVED_QOE_EXCLUSION) != 1:
        p.error('the historical QoE declaration did not match')
    if text.count(ARCHIVED_FUNDING_LINE) != 1 or text.count(ARCHIVED_CASH_LINE) != 1:
        p.error('the historical cash/debt declarations did not match')
    if text.count(ARCHIVED_LEDGER_READINESS) != 1:
        p.error('the historical ledger readiness declaration did not match')
    text = (text.replace(ARCHIVED_LEDGER_READINESS, GUARDED_LEDGER_READINESS)
                .replace(ARCHIVED_FORMULA_LINE, GUARDED_FORMULA_LINE)
                .replace(ARCHIVED_PEG_FORMULA_LINE, GUARDED_PEG_FORMULA_LINE)
                .replace(ARCHIVED_FUNDING_LINE, GUARDED_FUNDING_LINE)
                .replace(ARCHIVED_CASH_LINE, GUARDED_CASH_LINE)
                .replace(ARCHIVED_QOE_TEST, GUARDED_QOE_TEST)
                .replace(ARCHIVED_QOE_EXCLUSION, GUARDED_QOE_EXCLUSION))
    for address in CLOSING_DECLARATIONS:
        legacy = closing_formula(address, False).replace("'", "\\'")
        guarded = closing_formula(address, True).replace("'", "\\'")
        if text.count(legacy) != 1:
            p.error(f'the historical closing test at {address} did not match')
        text = text.replace(legacy, guarded)
    node = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE')
    modules = os.environ.get('CODEX_PRIMARY_RUNTIME_NODE_MODULES')
    if not node or not modules:
        p.error('set CODEX_PRIMARY_RUNTIME_NODE and CODEX_PRIMARY_RUNTIME_NODE_MODULES for the bundled Artifact Tool')
    with TemporaryDirectory(prefix='nova-editable-input-signs-') as work:
        temp = Path(work)
        (temp/'node_modules').symlink_to(Path(modules).resolve(), target_is_directory=True)
        builder = temp/'build.mjs'
        builder.write_text(text, encoding='utf-8')
        run([node, str(builder), str(temp/'export')],cwd=temp,check=True)
        package(native,temp/'export/NovaBite_FDD.xlsx',destination)


if __name__ == '__main__':
    main()
