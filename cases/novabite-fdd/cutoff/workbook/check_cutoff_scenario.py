#!/usr/bin/env python3
"""Reopen the shipped scenario and recalculate disposable mutations in LibreOffice."""
from argparse import ArgumentParser
from pathlib import Path
from subprocess import run, PIPE
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from zipfile import ZipFile

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS = {"x": MAIN}
EDITABLE = {"C7", "C8", "C9"}
TAB = "xl/worksheets/sheet1.xml"
OTHER = "xl/worksheets/sheet2.xml"
ET.register_namespace("x", MAIN)


def tag(name):
    return f"{{{MAIN}}}{name}"


def inspect(path, validate_lock=False):
    with ZipFile(path) as z:
        xml = lambda member: ET.fromstring(z.read(member))
        text = [
            "".join(x.text or "" for x in n.findall(".//x:t", NS))
            for n in xml("xl/sharedStrings.xml").findall("x:si", NS)
        ] if "xl/sharedStrings.xml" in z.namelist() else []
        s = xml(TAB)
        cells = {n.attrib["r"]: n for n in s.findall(".//x:sheetData/x:row/x:c", NS)}
        if validate_lock:
            settings = xml("xl/workbook.xml").find("x:calcPr", NS)
            assert settings.attrib["calcMode"] == "autoNoTable"
            assert tuple(settings.attrib[k] for k in ("iterate", "iterateCount", "iterateDelta")) == ("1","100","0.001")
            for sheet in [s,xml(OTHER)]:
                assert sheet.find("x:sheetProtection", NS).attrib["sheet"] == "1"
            styles = list(xml("xl/styles.xml").find("x:cellXfs", NS))
            def unlocked(c):
                protection = styles[int(c.attrib.get("s",0))].find("x:protection", NS)
                return protection is not None and protection.attrib.get("locked") == "0"
            assert {k for k,c in cells.items() if unlocked(c)} == EDITABLE
            assert not any(unlocked(c) for c in xml(OTHER).findall(".//x:sheetData/x:row/x:c", NS))
            assert {n.attrib["sqref"] for n in s.findall("x:dataValidations/x:dataValidation", NS)} == EDITABLE
            assert all(n.attrib.get("showErrorMessage")=="1" and n.attrib.get("errorStyle","stop")=="stop"
                       for n in s.findall("x:dataValidations/x:dataValidation", NS))
            for address in ("C5","C10","D22","D23","D25","C30","D31","D32"):
                assert cells[address].find("x:f", NS) is not None, address
        def val(c):
            if c is None:
                return None
            typ = c.attrib.get("t", "n")
            raw = c.findtext("x:v", None, NS)
            if typ == "s" and raw is not None:
                return text[int(raw)]
            if typ == "inlineStr":
                return "".join(n.text or "" for n in c.findall(".//x:t", NS)) or None
            if raw in {None, ""}:
                return None
            if typ == "str":
                return raw
            if typ == "e":
                raise AssertionError(f"{c.attrib['r']}: Excel formula error {raw}")
            return float(raw)
        addresses=("C5","C10","C20","C21","C22","C23","C24","C25","C26","D22","D23","D25","C30","D31","D32")
        return {key:val(cells.get(key)) for key in addresses}


def mutation(source, dest, changes):
    with ZipFile(source) as src, ZipFile(dest,"w") as out:
        sheet = ET.fromstring(src.read(TAB))
        cells = {n.attrib["r"]:n for n in sheet.findall(".//x:sheetData/x:row/x:c", NS)}
        for key,value in changes.items():
            c=cells[key]
            for child in list(c):
                c.remove(child)
            if value is not None:
                c.attrib["t"]="inlineStr"
                ET.SubElement(ET.SubElement(c,tag("is")),tag("t")).text=value
            else:
                c.attrib.pop("t",None)
        # Force LibreOffice/Excel to calculate rather than reuse caches from the untouched file.
        for c in cells.values():
            if c.find("x:f", NS) is not None:
                for child in list(c):
                    if child.tag == tag("v"):
                        c.remove(child)
                c.attrib.pop("t",None)
        wb = ET.fromstring(src.read("xl/workbook.xml"))
        calc = wb.find("x:calcPr", NS)
        calc.set("fullCalcOnLoad","1")
        calc.set("forceFullCalc","1")
        calc.set("calcCompleted","0")
        new_parts={TAB:sheet,"xl/workbook.xml":wb}
        for item in src.infolist():
            content=ET.tostring(new_parts[item.filename],encoding="utf-8",xml_declaration=True) if item.filename in new_parts else src.read(item.filename)
            out.writestr(item,content)


def verify(path, expected, status):
    v=inspect(path)
    anchored={"C5":"HOLD: RQ-05 OPEN","C20":30600,"C21":2400,"C22":2100,"C23":26100,
              "C24":26450,"C25":-350,"C26":3650,"C30":0}
    assert all(v[k] == expected_value for (k,expected_value) in anchored.items()),v
    assert v["C10"]==status,v
    assert tuple(v[k] for k in ("D22","D23","D25"))==expected,v
    assert all(v[k]==(None if expected[0] is None else 0) for k in ("D31","D32")),v


def main():
    ap=ArgumentParser(description=__doc__)
    ap.add_argument("workbook",type=Path)
    ap.add_argument("--soffice",default="soffice")
    args=ap.parse_args()
    inspect(args.workbook,True)
    verify(args.workbook,(2150,26150,-300),"Ready (training)")
    blocked=(None,None,None)
    cases={
        "reference":({},(2150,26150,-300),"Ready (training)"),
        "po_a_unselected_b_blank":({"C7":"Exclude","C8":None},(2100,26100,-350),"Ready (training)"),
        "grni_b_incremental":({"C8":"New at closing"},(2100,26100,-350),"Ready (training)"),
        "missing_receipt":({"C9":"Missing"},blocked,"OPEN: missing GRN"),
        "blank_receipt":({"C9":None},blocked,"OPEN: missing GRN"),
        "blank_selected_grni":({"C8":None},blocked,"OPEN: check inputs"),
        "invalid_scope_paste":({"C7":"Unknown"},blocked,"OPEN: check inputs"),
    }
    with TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        inputs=tmp/"input"; inputs.mkdir()
        outputs=tmp/"output"; outputs.mkdir()
        for name,(edits,_,_) in cases.items():
            mutation(args.workbook,inputs/f"{name}.xlsx",edits)
        reply=run([args.soffice,f"-env:UserInstallation={(tmp/'lo-profile').as_uri()}",
                   "--headless","--convert-to","xlsx","--outdir",str(outputs),
                   *(str(inputs/f"{n}.xlsx") for n in cases)],
                  text=True,stdout=PIPE,stderr=PIPE,timeout=120,check=True)
        for name,(_,exp,status) in cases.items():
            candidate=outputs/f"{name}.xlsx"
            if not candidate.is_file():
                raise AssertionError(reply.stdout+"\n"+reply.stderr)
            verify(candidate,exp,status)
            print("PASS",name,exp)
    print("PASS: 7 independent recalculations, 3 unlocked controls and 2 protected sheets.")


if __name__=="__main__":
    main()
