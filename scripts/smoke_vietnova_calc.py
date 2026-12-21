#!/usr/bin/env python3
"""Optional public-engine smoke for the pinned FY2027 XLSX; requires installed LibreOffice Calc.

From the checkout: python3 scripts/smoke_vietnova_calc.py
Four separate input states, not a live-session rollback test or native Windows Excel.
"""
import argparse
import hashlib
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

PIN = "b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e"
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
NAMES = ("CFO View", "Control", "Commercial", "Finance", "Sales Input", "Finance Input", "Checks", "Start Here")
SHEETS = tuple(f"xl/worksheets/sheet{i}.xml" for i in range(1, 9))
STATES = {"baseline": (3, True), "incomplete": (4, False), "rolled_back": (3, False), "completed": (4, True)}
CELL = re.compile(rb'<x:c\b[^>]*?/>|<x:c\b[^>]*?(?<!/)>.*?</x:c>', re.S)
VALUE = re.compile(rb'<x:v(?:\s+[^>]*?)?\s*/>|<x:v(?:\s+[^>]*?)?>[^<]*</x:v>')
TOL = 0.000001  # VND 1 at the workbook's VND-million scale

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            sha.update(chunk)
    return sha.hexdigest()

def read_xml(archive, part):
    return ET.fromstring(archive.read(part))

def xml_cells(archive, part):
    return read_xml(archive, part).findall("x:sheetData/x:row/x:c", NS)

def names(archive):
    return tuple(s.get("name") for s in read_xml(archive, "xl/workbook.xml").findall("x:sheets/x:sheet", NS))

def formula_inventory(archive):
    return {(sheet, c.get("r")): (f.text, tuple(sorted(f.attrib.items())))
            for sheet in SHEETS for c in xml_cells(archive, sheet)
            if (f := c.find("x:f", NS)) is not None}

def raw(archive, sheet, addr):
    cell = next((c for c in xml_cells(archive, sheet) if c.get("r") == addr), None)
    require(cell is not None and cell.find("x:f", NS) is None, f"Not an input cell: {sheet}:{addr}")
    return cell.findtext("x:v", None, NS)

def clear_caches(data, address=None, replacement=None):
    # Applies only to the pinned workbook byte format. No formula elements are changed.
    target = rb'\br="' + address.encode("ascii") + rb'"' if address else None
    removed = changed = 0

    def patch(m):
        nonlocal removed, changed
        token = m.group()
        if re.search(rb"<x:f(?:\s|>)", token):
            result, count = VALUE.subn(b"", token)
            require(count <= 1, "Unexpected multiple caches in one formula cell")
            removed += count
            return result
        if target and re.search(target, token.split(b">", 1)[0]):
            repl = b"" if replacement is None else f"<x:v>{replacement}</x:v>".encode("ascii")
            result, count = VALUE.subn(repl, token)
            require(count == 1, f"Unexpected source cache on input {address}")
            changed += 1
            return result
        return token

    result = CELL.sub(patch, data)
    require(changed == bool(target), f"Input patch for {address} did not match exactly")
    return result, removed

def make_fixtures(source, directory):
    directory.mkdir()
    with zipfile.ZipFile(source) as src:
        formulas = formula_inventory(src)
        require(names(src) == NAMES and len(formulas) == 4925, "Unexpected source workbook structure")
        require(raw(src,SHEETS[1],"C6") == "3" and raw(src,SHEETS[5],"G58") == "40", "Unexpected source Actual inputs")
        for label, (cutoff, receipt) in STATES.items():
            path = directory / (label + ".xlsx")
            removed = 0
            with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as out:
                for part in src.namelist():
                    data = src.read(part)
                    if part in SHEETS:
                        cell, value = (
                            ("C6", cutoff) if part == SHEETS[1] and cutoff != 3 else
                            ("G58", None) if part == SHEETS[5] and not receipt else (None, None))
                        data, count = clear_caches(data, cell, value)
                        removed += count
                    if part == "xl/workbook.xml":
                        require(data.count(b"<x:calcPr ") == 1, "Unexpected calculation settings")
                        data = data.replace(b"<x:calcPr ",b'<x:calcPr fullCalcOnLoad="1" ',1)
                    out.writestr(part, data)
            with zipfile.ZipFile(path) as out:
                require(formula_inventory(out)==formulas and removed==4892,
                        f"{label}: formula provenance or removed-cache count changed")
                require(raw(out,SHEETS[1],"C6")==str(cutoff) and raw(out,SHEETS[5],"G58")==("40" if receipt else None),
                        f"{label}: incorrect disposable input state")

def read_values(archive, sheet, shared):
    values = {}
    for c in xml_cells(archive, sheet):
        v = c.find("x:v", NS)
        t = c.get("t","n")
        text = v.text or "" if v is not None else None
        if text is not None:
            if t=="s":
                text = shared[int(text)]
            elif t=="b":
                require(text in ("0","1"),"Invalid Boolean cache")
                text = text == "1"
            elif t=="n" and text:
                text = float(text)
        values[c.get("r")] = text
    return values

def outcome(path):
    require(path.is_file(), f"Calc produced no output for {path.stem}")
    with zipfile.ZipFile(path) as arc:
        require(names(arc)==NAMES, f"{path.stem}: wrong exported worksheet order")
        path_to_strings = "xl/sharedStrings.xml"
        shared = ["".join(s.itertext()) for s in read_xml(arc,path_to_strings)] if path_to_strings in arc.namelist() else []
        f, fi, cf, ch = (read_values(arc, SHEETS[i-1], shared) for i in (4,6,1,7))
        f_formulas = {c.get("r") for c in xml_cells(arc,SHEETS[3]) if c.find("x:f",NS) is not None}
    return f, fi, cf, sum(ch.get(c+"17")=="Khớp" for c in "DEFGHIJKLMNO"), f_formulas

def near(x, y, label):
    require(type(x) in (int,float) and abs(x-y)<=TOL, f"{label}: {x!r} differs from {y!r} by more than 1 VND")

def ready(x, expected, label):
    # Calc versions may export booleans as numbers. Do not coerce cash or blank outputs.
    require(type(x) in (bool,int,float) and x==int(expected), f"{label}: wrong readiness value {x!r}")

def validate(output):
    results = {label: outcome(output/(label+".xlsx")) for label in STATES}
    baseline = results["baseline"][0]
    for label,(now,fi,cf,months,formulas) in results.items():
        cut, receipts = STATES[label]
        funded = cut==3 or receipts
        require(months==(12 if funded else 3), f"{label}: wrong number of reconciled months ({months})")
        if receipts:
            near(fi.get("G58"),40,label+" April receipt source")
        else:
            require(fi.get("G58") in (None,""), f"{label}: blank April receipt became numeric")
        ready(fi.get("G70"),receipts,label+" April Actual input")
        ready(now.get("G82"),funded,label+" April model input")
        require(cf.get("C7")==("OK" if funded else "Kiểm tra Finance Input"),f"{label}: wrong CFO readiness")
        for col in "DEF":
            for row in (10,15,23,24,45,61):
                addr=col+str(row)
                near(now.get(addr),baseline[addr],label+" preserved Jan–Mar "+addr)
        if not funded:
            require(cf.get("B16")=="n.a.", "Incomplete chain must not report minimum cash")
            for col in "GHIJKLMNO":
                for row in (45,57,61):
                    addr=col+str(row)
                    require(addr in formulas and now.get(addr) in (None,""),
                            f"Incomplete chain must retain but withhold Finance!{addr}, not zero or a dropped formula")
        elif label=="completed":
            near(now.get("G45"),35.123977,"Completed April Actual cash")
            near(now.get("G61"),0,"Completed April balance sheet")
            near(now.get("O45"),32.69757037256801,"Completed December forecast cash")
        else:
            near(now.get("G45"),47.70790713333334,label+" April forecast cash")
            near(now.get("O45"),32.579295004888,label+" December forecast cash")
            if label=="rolled_back":
                for address in ("G45","O45"):
                    near(now.get(address),baseline[address],label+" restores saved-Base "+address)
        near(now.get("G10"),86.604711 if cut==3 else 93.990088,label+" April net sales")
        print(f"{label}: {months} reconciled months, April cash {now.get('G45')!r}, December cash {now.get('O45')!r}")

def run_process(args, timeout):
    try:
        p = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True, text=True,
                           encoding="utf8", errors="replace", timeout=timeout, check=False)
    except subprocess.TimeoutExpired as exc:
        raise ValueError(f"LibreOffice did not finish within {timeout}s") from exc
    require(p.returncode==0, f"LibreOffice exited {p.returncode}: {(p.stderr or p.stdout).strip()[-1200:]}")
    return (p.stdout or p.stderr).strip()

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("workbook", nargs="?", type=Path, default=Path("site/public/downloads/VietNova_FPA_Excel_v2.xlsx"))
    cli.add_argument("--soffice", help="path or command name for an already installed LibreOffice Calc executable")
    args = cli.parse_args()
    executable = shutil.which(args.soffice) if args.soffice else shutil.which("soffice") or shutil.which("libreoffice")
    if not executable:
        print("LibreOffice Calc not found. Use an already installed soffice/libreoffice on PATH or pass --soffice.",file=sys.stderr)
        return 2

    try:
        source = args.workbook.resolve()
        require(digest(source)==PIN,"Workbook differs from the pinned FY2027 release")
        try:
            with tempfile.TemporaryDirectory(prefix="vietnova-calc-") as tmp:
                root = Path(tmp)
                inputs, outputs, profile = (root/p for p in ("input","output","profile"))
                make_fixtures(source, inputs)
                outputs.mkdir()
                base = [executable, "-env:UserInstallation=" + profile.as_uri()]
                version = run_process(base+["--version"],20)
                require("LibreOffice" in version, "Executable did not report a LibreOffice version")
                print(version, flush=True)
                print("Cash in VND millions; numeric check tolerance: 1 VND.", flush=True)
                run_process(base+["--headless","--norestore","--convert-to","xlsx:Calc MS Excel 2007 XML",
                                  "--outdir",str(outputs)]+[str(inputs/(label+".xlsx")) for label in STATES],180)
                validate(outputs)
        finally:
            require(digest(source)==PIN,"The source XLSX must remain byte-for-byte unchanged")
    except (OSError, ValueError, ET.ParseError, zipfile.BadZipFile) as exc:
        print(f"VietNova Calc smoke FAILED: {exc}",file=sys.stderr)
        return 1
    print("PASS: four independent cache-free Calc states, original XLSX unchanged; not native Excel.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
