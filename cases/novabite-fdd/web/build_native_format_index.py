#!/usr/bin/env python3
"""Build an OOXML format index for the two pinned NovaBite XLSX files.

The original workbook-data.js and scenario-workbook-data.js payloads remain
formula-and-value-only; this metadata is independently derived and fail-closed.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
from posixpath import normpath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

CONFIG = {
    "original": (
        "NovaBite_FDD.xlsx",
        "0e8d84ba2086aae1d021fd0cef9356a2338e28a6dac8b54866aaddfedd2a36a1",
    ),
    "scenario": (
        "NovaBite_Cutoff_Scenario.xlsx",
        "6c61b498f7c8afc123e2b2c00e20cebf425d1f7630f032780b3671afa272deac",
    ),
}
NS = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
TRUE = {"1", "true"}
FALSE = {"0", "false"}


def format_index(path, expected):
    digest = sha256(path.read_bytes()).hexdigest()
    if digest != expected:
        raise ValueError(f"{path.name} does not match the pinned SHA-256")
    with ZipFile(path) as z:
        def xml(member):
            return ET.fromstring(z.read(member))
        style = xml("xl/styles.xml")
        styles = list(style.find("x:cellXfs", NS))
        formats = {x.get("numFmtId"): x.get("formatCode") for x in style.findall("x:numFmts/x:numFmt", NS)}
        shared = [
            "".join(t.text or "" for t in si.findall(".//x:t", NS))
            for si in xml("xl/sharedStrings.xml").findall("x:si", NS)
        ] if "xl/sharedStrings.xml" in z.namelist() else []
        workbook = xml("xl/workbook.xml")
        prop = workbook.find("x:workbookPr", NS)
        date1904 = prop is not None and prop.get("date1904") in TRUE
        rel = {x.get("Id"): x.get("Target") for x in xml("xl/_rels/workbook.xml.rels")}
        sheets = {}
        for meta in workbook.findall(".//x:sheet", NS):
            target = rel[meta.get(RID)]
            filename = target[1:] if target.startswith("/") else normpath("xl/" + target)
            sheet = xml(filename)
            cells = {c.get("r"): c for c in sheet.findall(".//x:sheetData/x:row/x:c", NS)}
            numbers = {}
            controls = {}
            for address, c in cells.items():
                xf = styles[int(c.get("s", "0"))]
                code = xf.get("numFmtId", "0")
                # Retain the native code even if a styled cell is blank or text.
                # The browser only applies numeric/day rendering to stored numeric values.
                if code != "0" and xf.get("applyNumberFormat", "1") in TRUE:
                    if code not in formats:
                        raise ValueError(f"Unknown applied number format {code} at {meta.get('name')}!{address}")
                    numbers[address] = int(code)
            guard = sheet.find("x:sheetProtection", NS)
            if guard is not None and guard.get("sheet") in TRUE:
                for dv in sheet.findall("x:dataValidations/x:dataValidation", NS):
                    address = dv.get("sqref", "")
                    if dv.get("type") != "list" or not re.fullmatch(r"[A-Z]+[1-9][0-9]*", address):
                        continue
                    c = cells.get(address)
                    if c is None or c.find("x:f", NS) is not None:
                        continue
                    xf = styles[int(c.get("s", "0"))]
                    lock = xf.find("x:protection", NS)
                    if xf.get("applyProtection") not in TRUE or lock is None or lock.get("locked") not in FALSE:
                        continue
                    source = dv.findtext("x:formula1", "", NS)
                    if not (source.startswith('"') and source.endswith('"')):
                        continue
                    row = re.search(r"[0-9]+$", address).group(0)
                    label_cell = cells.get("B" + row)
                    value = label_cell.findtext("x:v", "", NS) if label_cell is not None else ""
                    label = shared[int(value)] if label_cell is not None and label_cell.get("t") == "s" else value
                    if label_cell is not None and label_cell.get("t") == "inlineStr":
                        label = "".join(t.text or "" for t in label_cell.findall(".//x:t", NS))
                    if not label:
                        raise ValueError(f"No native input label at {address}")
                    controls[address] = {"label": label, "choices": source[1:-1].split(","),
                                         "stop": dv.get("showErrorMessage") in TRUE and dv.get("errorStyle", "stop") == "stop"}
            if numbers or controls:
                sheets[meta.get("name")] = {"numbers": numbers, "controls": controls}
    return {"sha256": digest, "date1904": date1904, "formats": formats, "sheets": sheets}


def main():
    parser = ArgumentParser(description=__doc__)
    here = Path(__file__).resolve().parent
    parser.add_argument("--case", type=Path, default=here.parent)
    parser.add_argument("--output", type=Path, default=here / "workbook-format-data.js")
    args = parser.parse_args()
    result = {k: format_index(args.case / filename, digest) for k, (filename, digest) in CONFIG.items()}
    controls = result["scenario"]["sheets"]["Cutoff scenario"]["controls"]
    if set(controls) != {"C7", "C8", "C9"} or not all(c["stop"] for c in controls.values()):
        raise ValueError("The companion is expected to have exactly three unlocked Stop dropdown controls.")
    payload = json.dumps(result, ensure_ascii=True, separators=(",", ":"))
    args.output.write_text("/* Generated by build_native_format_index.py from pinned OOXML styles. */\n"
                           "window.NOVABITE_FORMATS = " + payload + ";\n", encoding="utf-8")
    print("Original:", len(result["original"]["formats"]), "format codes. Companion:",
          len(result["scenario"]["formats"]), "format codes;", len(controls), "native dropdown inputs.")


if __name__ == "__main__":
    main()
