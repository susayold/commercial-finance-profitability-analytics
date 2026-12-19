#!/usr/bin/env python3
"""Optional Calc checks for the FY2027 YTD window. Uses an installed soffice; never edits the source XLSX."""
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
import argparse, zipfile, shutil
import smoke_vietnova_calc as z
sheet = z.SHEETS
X = '{' + z.NS['x'] + '}'
cfo = {'L10': ('Commercial', 18, 2), 'L11': ('Commercial', 13, 2), 'L12': ('Finance', 15, 3), 'M10': ('Commercial', 14, 2), 'M11': ('Commercial', 17, 2), 'M12': ('Finance', 16, 3)}
months = 'DEFGHIJKLMNO'
fixtures = {'cutoff0': (0, 'src'), 'cutoff3': (3, 'src'), 'cutoff4': (4, 'src'), 'incomplete12': (12, 'src'), 'missing_april_opex': (4, 'missing'), 'zero_april_ebitda': (4, 'zero'), 'synthetic_ytd_complete12': (12, 'complete'), 'cutoff4_invalid_forecast_tax': (4, 'invalidtax'), 'fractional_cutoff': (3.5, 'src'), 'text_cutoff': ('4', 'textCut')}

def upd(root, a, v):
    c = next((i for i in root.iter(X + 'c') if i.get('r') == a))
    assert c.find(X + 'f') is None and c.get('t', 'n') == 'n'
    q = c.find(X + 'v')
    if v is None:
        if q is not None:
            c.remove(q)
    else:
        if q is None:
            q = ET.SubElement(c, X + 'v')
        q.text = str(v)

def check(book, exe):
    with TemporaryDirectory(prefix='vietnova-cfo-ytd-index-') as tmp:
        tmp = Path(tmp)
        inp = tmp / 'in'
        out = tmp / 'out'
        inp.mkdir()
        out.mkdir()
        with zipfile.ZipFile(book) as source:
            inventory = z.formula_inventory(source)
            raw_sales = {i.get('r'): i.findtext(X + 'v') for i in z.xml_cells(source, sheet[4])}
            raw_fi = {i.get('r'): i.findtext(X + 'v') for i in z.xml_cells(source, sheet[5])}
            for name, (n, state) in fixtures.items():
                removed = 0
                f = inp / (name + '.xlsx')
                with zipfile.ZipFile(f, 'w', zipfile.ZIP_DEFLATED) as dst:
                    for part in source.namelist():
                        data = source.read(part)
                        if part in sheet:
                            data, m = z.clear_caches(data)
                            removed += m
                            if part == sheet[1] or (part == sheet[4] and state == 'complete') or (part == sheet[5] and state != 'src'):
                                tree = ET.fromstring(data)
                                if part == sheet[1]:
                                    upd(tree, 'C6', n)
                                    if state == 'textCut':
                                        next((c for c in tree.iter(X + 'c') if c.get('r') == 'C6')).set('t', 'str')
                                if part == sheet[4]:
                                    for i in range(25, 57):
                                        for dstcol, srccol in zip('EFGHIJKLMN', ('Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AH'), strict=True):
                                            v = raw_sales[srccol + str(i)]
                                            assert v is not None
                                            upd(tree, dstcol + str(i), v)
                                if part == sheet[5]:
                                    if state in ('zero', 'missing'):
                                        upd(tree, 'G57', '15.207204' if state == 'zero' else None)
                                    if state == 'invalidtax':
                                        upd(tree, 'C94', None)
                                    if state == 'complete':
                                        for m in months[4:]:
                                            upd(tree, m + '57', raw_fi[m + '13'])
                                data = ET.tostring(tree, encoding='utf-8')
                        if part == 'xl/workbook.xml':
                            assert data.count(b'<x:calcPr ') == 1
                            data = data.replace(b'<x:calcPr ', b'<x:calcPr fullCalcOnLoad="1" ')
                        dst.writestr(part, data)
                with zipfile.ZipFile(f) as check:
                    now = z.formula_inventory(check)
                    z.require(now == inventory and len(now) == 4925 and (removed == 4892), name + ': source formulas/caches changed')
        args = [exe, '-env:UserInstallation=' + (tmp / 'profile').as_uri()]
        print(z.run_process(args + ['--version'], 20), flush=True)
        z.run_process(args + ['--headless', '--norestore', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', str(out)] + [str(inp / (k + '.xlsx')) for k in fixtures], 180)
        for case, (cut, state) in fixtures.items():
            with zipfile.ZipFile(out / (case + '.xlsx')) as arc:
                dststr = [''.join(s.itertext()) for s in z.read_xml(arc, 'xl/sharedStrings.xml')]
                cache = {k: z.read_values(arc, sheet[k], dststr) for k in (0, 2, 3)}
                actual = cache[0]
                for a, (_, row, k) in cfo.items():
                    count = cut if type(cut) is int and 1 <= cut <= 12 else 0
                    values = [cache[k].get(m + str(row)) for m in months[:count]]
                    expected = sum(values) if count and all((type(x) in (float, int) for x in values)) else 'n.a.'
                    if isinstance(expected, float):
                        z.near(actual[a], expected, case + ' ' + a)
                    else:
                        assert actual[a] == expected, (case, a, expected, actual[a])
                for row in range(10, 13):
                    a, b = (actual[c + str(row)] for c in 'LM')
                    change = a - b if type(a) is type(b) is float else 'n.a.'
                    chrate = change / abs(b) if type(change) is float and b != 0 else 'n.a.'
                    for dest, expected in [('N', change), ('O', chrate)]:
                        v = actual[dest + str(row)]
                        if type(expected) is float:
                            z.near(v, expected, case + ' ' + dest + str(row))
                        else:
                            assert v == expected, (case, dest, row, v, expected)
                if case == 'cutoff3':
                    z.near(actual['L12'], 17.028351, case + ' YTD EBITDA')
                    z.near(actual['M12'], 25.3951, case + ' YTD approved EBITDA')
                if state == 'complete':
                    assert all((type(actual[a]) is float for a in cfo))
                    for i in range(10, 13):
                        z.near(actual['L' + str(i)], actual['H' + str(i)], case + ' actual equals FY when cutoff=12')
                if state == 'invalidtax':
                    z.near(actual['L12'], 26.835555, case + ' unaffected YTD EBITDA')
                    z.near(cache[3]['G45'], 35.123977, case + ' unchanged April Actual cash')
                    assert cache[3]['H45'] in (None, '')
                    assert 'Finance Input' in actual['C7']
                if state == 'missing':
                    assert actual['L12'] == 'n.a.' and type(actual['M12']) is float
                if state == 'zero':
                    z.near(cache[3]['G15'], 0, case + ' zero in-scope April EBITDA')
                    z.near(actual['L12'], 17.028351, case + ' retained four-month actual EBITDA')
                print(case, {a: actual[a] for a in cfo}, flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('workbook', nargs='?', type=Path, default=Path('site/public/downloads/VietNova_FPA_Excel_v2.xlsx'))
    parser.add_argument('--soffice', help='command/path for already installed LibreOffice')
    parser.add_argument('--sha256', default=z.PIN, help='explicit digest to reproduce a prior workbook')
    args = parser.parse_args()
    exe = shutil.which(args.soffice) if args.soffice else shutil.which('soffice') or shutil.which('libreoffice')
    if not exe:
        parser.exit(2, 'LibreOffice not found; use an already installed executable via --soffice.\n')
    book = args.workbook.resolve()
    try:
        z.require(z.digest(book) == args.sha256, 'wrong workbook bytes')
        try:
            check(book, exe)
        finally:
            z.require(z.digest(book) == args.sha256, 'source workbook changed')
    except (OSError, ValueError, AssertionError, zipfile.BadZipFile, ET.ParseError) as exc:
        parser.exit(1, f'VietNova YTD Calc check failed: {exc}\n')
    print('PASS: ten disposable cache-free fixtures; source workbook unchanged; not native Excel.')
    return 0
if __name__ == '__main__':
    raise SystemExit(main())
