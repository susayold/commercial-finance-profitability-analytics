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
SCENARIO_HEAD = "b85904f756d3b291d82cbce5f56fcecd5174912b"
SCENARIO_BLOB = "46a30aa447adfd4ef880e631d5d11f96ceb11af8"
PROFILES = {
    "original": (HEAD, GIT_BLOB, "NovaBite_FDD.xlsx", "workbook-data.js", "NOVABITE_WORKBOOK"),
    "scenario": (SCENARIO_HEAD, SCENARIO_BLOB, "NovaBite_Cutoff_Scenario.xlsx", "scenario-workbook-data.js", "NOVABITE_SCENARIO_WORKBOOK"),
}
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def workbook_data(source, profile="original"):
    head, expected_blob, *_ = PROFILES[profile]
    raw = source.read_bytes()
    blob = sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()
    if blob != expected_blob:
        raise ValueError(f"Workbook Git blob {blob} does not match pinned {profile} draft {expected_blob}")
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
    return {"draftHead": head, "gitBlob": blob, "sha256": sha256(raw).hexdigest(),
            "sheetCount": len(sheets), "formulaCount": sum(c[1] is not None for s in sheets for c in s["cells"].values()),
            "sheets": sheets}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("xlsx", nargs="?", type=Path)
    parser.add_argument("--profile", choices=PROFILES, default="original")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    _, _, source_name, out_name, identifier = PROFILES[args.profile]
    data = workbook_data(args.xlsx or here.parent / source_name, args.profile)
    header = "/* Generated from pinned draft XLSX; see build_workbook_snapshot.py. */" + chr(10)
    output = header + "window." + identifier + " = " + json.dumps(data, ensure_ascii=True, separators=(",", ":")) + ";" + chr(10)
    (args.output or here / out_name).write_text(output, encoding="utf-8")
    print(f"{data['sheetCount']} sheets; {data['formulaCount']} authored formulas; SHA256 {data['sha256']}")


if __name__ == "__main__":
    main()
