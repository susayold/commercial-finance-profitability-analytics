#!/usr/bin/env python3
"""Extract authored formulas and cached values from the exact draft Excel file."""
from argparse import ArgumentParser
from hashlib import sha1, sha256
import json
from pathlib import Path, PurePosixPath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

HEAD = "2b57087aa3fe7e844cbbc140c5c0f7ff61eb6aa9"
GIT_BLOB = "25eb85ebe8648c26cfbabeea3a72c1ffa36f8b7a"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def workbook_data(source):
    raw = source.read_bytes()
    blob = sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()
    if blob != GIT_BLOB:
        raise ValueError(f"Workbook Git blob {blob} does not match pinned draft {GIT_BLOB}")
    with ZipFile(source) as z:
        xml = lambda p: ET.fromstring(z.read(p))
        shared = [
            "".join(t.text or "" for t in si.findall(".//s:t", NS))
            for si in xml("xl/sharedStrings.xml").findall("s:si", NS)
        ] if "xl/sharedStrings.xml" in z.namelist() else []
        rel = {item.attrib["Id"]: item.attrib["Target"] for item in xml("xl/_rels/workbook.xml.rels")}
        sheets = []
        for sheet in xml("xl/workbook.xml").findall(".//s:sheet", NS):
            target = rel[sheet.attrib[RID]]
            path = target.lstrip("/") if target.startswith("/") else str(PurePosixPath("xl") / target)
            cells = {}
            for cell in xml(path).findall(".//s:sheetData/s:row/s:c", NS):
                name = cell.attrib["r"]
                form = cell.find("s:f", NS)
                val = cell.findtext("s:v", default=None, namespaces=NS)
                kind = cell.attrib.get("t", "n")
                if kind == "s" and val is not None:
                    val = shared[int(val)]
                if kind == "inlineStr":
                    val = "".join(x.text or "" for x in cell.findall(".//s:t", NS))
                if kind == "b" and val is not None:
                    val = val == "1"
                if kind == "n" and val is not None:
                    val = float(val) if re.search(r"[.eE]", val) else int(val)
                if val is not None or form is not None:
                    if form is not None and not form.text:
                        raise ValueError(f"Unexpected non-authored formula at {sheet.attrib['name']}!{name}")
                    cells[name] = [val, ("=" + form.text) if form is not None else None]
            sheets.append({"name": sheet.attrib["name"], "cells": cells})
    return {"draftHead": HEAD, "gitBlob": blob, "sha256": sha256(raw).hexdigest(),
            "sheetCount": len(sheets), "formulaCount": sum(c[1] is not None for s in sheets for c in s["cells"].values()),
            "sheets": sheets}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("xlsx", nargs="?", type=Path, default=Path(__file__).resolve().parent.parent / "NovaBite_FDD.xlsx")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parent / "workbook-data.js")
    args = parser.parse_args()
    data = workbook_data(args.xlsx)
    output = "/* Generated from pinned draft XLSX; see build_workbook_snapshot.py. */\nwindow.NOVABITE_WORKBOOK = " + json.dumps(data, ensure_ascii=True, separators=(",", ":")) + ";\n"
    args.output.write_text(output, encoding="utf-8")
    print(f"{data['sheetCount']} sheets; {data['formulaCount']} authored formulas; SHA256 {data['sha256']}")


if __name__ == "__main__":
    main()
