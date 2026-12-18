#!/usr/bin/env python3
"""Apply native worksheet protection to an exported Artifact Tool companion workbook.

Protection is an editing guard, not a password/security feature. Only the three
scenario controls are unlocked. The original NovaBite file is never opened for writing.
"""
from argparse import ArgumentParser
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from xml.etree import ElementTree as ET
from zipfile import ZipFile

MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS = {"x": MAIN}
EDITABLE = {"C7", "C8", "C9"}
TARGET = "xl/worksheets/sheet1.xml"
REFERENCE = "xl/worksheets/sheet2.xml"
STYLES = "xl/styles.xml"
ET.register_namespace("x", MAIN)


def tag(name):
    return f"{{{MAIN}}}{name}"


def protect(data):
    raw = ZipFile(BytesIO(data))
    changes = {}
    styles = ET.fromstring(raw.read(STYLES))
    formats = styles.find("x:cellXfs", NS)
    if formats is None:
        raise ValueError("The workbook does not contain cell styles.")
    initial = list(formats)
    if any(x.find("x:protection", NS) is not None for x in initial):
        raise ValueError("Unexpected prior cell protection; do not overwrite it.")
    workbook = ET.fromstring(raw.read("xl/workbook.xml"))
    assert [n.attrib["name"] for n in workbook.findall(".//x:sheets/x:sheet", NS)] == [
        "Cutoff scenario", "Reference"
    ], "Unexpected worksheet ordering"
    unlocked_styles = {}
    for name in (TARGET, REFERENCE):
        sheet = ET.fromstring(raw.read(name))
        if sheet.find("x:sheetProtection", NS) is not None:
            raise ValueError("Worksheet already has protection.")
        if name == TARGET:
            edited = set()
            for c in sheet.findall(".//x:sheetData/x:row/x:c", NS):
                if c.attrib["r"] not in EDITABLE:
                    continue
                if c.find("x:f", NS) is not None:
                    raise ValueError("Cannot unlock a formula cell.")
                edited.add(c.attrib["r"])
                original = int(c.attrib.get("s", 0))
                if original not in unlocked_styles:
                    clone = deepcopy(initial[original])
                    clone.attrib["applyProtection"] = "1"
                    prop = ET.Element(tag("protection"), {"locked": "0"})
                    extensions = clone.find("x:extLst", NS)
                    if extensions is None:
                        clone.append(prop)
                    else:
                        clone.insert(list(clone).index(extensions), prop)
                    unlocked_styles[original] = len(formats)
                    formats.append(clone)
                c.attrib["s"] = str(unlocked_styles[original])
            if edited != EDITABLE:
                raise ValueError(f"Unexpected input cells: {edited}")
        guard = ET.Element(tag("sheetProtection"), {
            "sheet": "1", "objects": "1", "scenarios": "1",
            "selectLockedCells": "0", "selectUnlockedCells": "0"
        })
        predecessor = sheet.find("x:sheetCalcPr", NS)
        if predecessor is None:
            predecessor = sheet.find("x:sheetData", NS)
        if predecessor is None:
            raise ValueError("Missing worksheet data.")
        sheet.insert(list(sheet).index(predecessor)+1, guard)
        changes[name] = ET.tostring(sheet, encoding="utf-8", xml_declaration=True)
    formats.attrib["count"] = str(len(formats))
    changes[STYLES] = ET.tostring(styles, encoding="utf-8", xml_declaration=True)
    target = BytesIO()
    with ZipFile(target, "w") as z:
        for member in raw.infolist():
            z.writestr(member, changes.get(member.filename, raw.read(member.filename)))
    raw.close()
    return target.getvalue()


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument("xlsx", type=Path)
    args = p.parse_args()
    guarded = protect(args.xlsx.read_bytes())
    with NamedTemporaryFile(dir=args.xlsx.parent, delete=False) as temp:
        temp.write(guarded)
        name = temp.name
    Path(name).replace(args.xlsx)
