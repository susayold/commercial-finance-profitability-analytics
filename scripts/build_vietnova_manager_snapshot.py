#!/usr/bin/env python3
"""Pack an untouched, pinned Excel workbook into a local browser-inspection snapshot."""
import argparse
import base64
import gzip
import hashlib
import io
import json
import posixpath
import re
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

PIN = "0006dedce13c51940dbbafd11de65a351f93d0857463e42ab6a44f038a8cc356"
SHEETS = ("CFO View", "Control", "Commercial", "Finance", "Sales Input", "Finance Input", "Checks", "Start Here")
MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS = {"x": MAIN}
A1 = re.compile(r"([A-Z]+)([1-9][0-9]*)\Z")

def col_index(s):
    n = 0
    for char in s:
        n = 26 * n + ord(char) - 64
    return n

def build(file_bytes):
    actual = hashlib.sha256(file_bytes).hexdigest()
    if actual != PIN:
        raise ValueError("Workbook SHA-256 does not match the reviewed VietNova FY2027 XLSX.")
    counts = Counter()
    with ZipFile(io.BytesIO(file_bytes)) as arc:
        def xml(name):
            return ET.fromstring(arc.read(name))
        wb = xml("xl/workbook.xml")
        sh_list = wb.findall("x:sheets/x:sheet", NS)
        if tuple(s.get("name") for s in sh_list) != SHEETS:
            raise ValueError("Unexpected sheet order or names")
        paths = {}
        for v in xml("xl/_rels/workbook.xml.rels"):
            if v.get("TargetMode") == "External":
                raise ValueError("External workbook relationship")
            target = v.attrib["Target"]
            paths[v.attrib["Id"]] = target.lstrip("/") if target.startswith("/") else posixpath.normpath("xl/" + target)
        style = xml("xl/styles.xml")
        formats = {int(x.attrib["numFmtId"]): x.attrib["formatCode"] for x in style.findall("x:numFmts/x:numFmt", NS)}
        xfs = [int(x.attrib["numFmtId"]) for x in style.findall("x:cellXfs/x:xf", NS)]
        strings = []
        if "xl/sharedStrings.xml" in arc.namelist():
            for si in xml("xl/sharedStrings.xml").findall("x:si", NS):
                strings.append("".join(t.text or "" for t in si.iter(f"{{{MAIN}}}t")))
        sheets = []
        for sh in sh_list:
            root = xml(paths[sh.attrib[f"{{{RELS}}}id"]])
            if root.findall("x:mergeCells/x:mergeCell", NS):
                raise ValueError("Unexpected merged cells")
            cells, coordinates = [], set()
            rows = cols = 0
            for c in root.findall("x:sheetData/x:row/x:c", NS):
                a = c.attrib["r"]
                m = A1.fullmatch(a)
                if m is None or a in coordinates:
                    raise ValueError("Invalid or duplicate cell address: " + a)
                coordinates.add(a)
                rows = max(rows, int(m[2]))
                cols = max(cols, col_index(m[1]))
                f, v = c.find("x:f", NS), c.find("x:v", NS)
                kind = c.get("t", "n")
                format_id = xfs[int(c.get("s", "0"))]
                if kind not in {"n","str","s","inlineStr","b","e"}:
                    raise ValueError("Unsupported exact cell type " + kind)
                if f is not None and (f.get("t") not in (None, "normal") or not f.text):
                    raise ValueError("Unexpected non-plain cell formula at " + a)
                raw = None if v is None else (v.text or "")
                inline = c.find("x:is", NS)
                if kind == "inlineStr" and inline is not None:
                    raw = "".join(t.text or "" for t in inline.iter(f"{{{MAIN}}}t"))
                formula = None if f is None else f.text
                if formula is not None:
                    counts["formulas"] += 1
                    if raw is None:
                        counts["missingFormulaCaches"] += 1
                if raw is not None:
                    counts["savedValues"] += 1
                # Styled blanks stay blank, including those with a number format. Preserve its metadata when present.
                if raw is not None or formula is not None or format_id != 0:
                    cells.append([a, kind, format_id, raw, formula])
            sheets.append({"name":sh.attrib["name"],"rows":rows,"cols":cols,"cells":cells})
    if (counts["formulas"], counts["missingFormulaCaches"]) != (4925,33):
        raise ValueError("Unexpected formula/cache inventory " + str(counts))
    return {"schema":1,"sha":PIN,"bytes":len(file_bytes),"formats":formats,"sharedStrings":strings,
            "formulaCount":counts["formulas"],"missingCacheCount":counts["missingFormulaCaches"],
            "savedValueCount":counts["savedValues"],"sheets":sheets}

def encode(value):
    raw = json.dumps(value, ensure_ascii=False, separators=(",",":"), sort_keys=True).encode("utf8")
    stream = io.BytesIO()
    with gzip.GzipFile(filename="", fileobj=stream, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(raw)
    b64 = base64.b64encode(stream.getvalue()).decode("ascii")
    out = "// Generated by build_vietnova_manager_snapshot.py; do not hand-edit.\n"
    out += "globalThis.VIETNOVA_FY27_SNAPSHOT_GZIP =\n  "
    out += " +\n  ".join(json.dumps(b64[i:i+120]) for i in range(0,len(b64),120))
    return (out+";\n").encode("ascii"), len(raw), len(stream.getvalue())

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("workbook", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--check", action="store_true", help="check the existing snapshot exactly without rewriting")
    a = p.parse_args()
    doc = build(a.workbook.read_bytes())
    asset, raw, packed = encode(doc)
    if a.check:
        if a.output.read_bytes() != asset:
            raise SystemExit("Snapshot differs from the exact source")
    else:
        a.output.write_bytes(asset)
    print(f"{len(doc['sheets'])} sheets, {doc['savedValueCount']} saved values, {doc['formulaCount']} formulas, "
          f"{doc['missingCacheCount']} formulas without cache. Bytes: JSON {raw}, gzip {packed}, JS {len(asset)}.")
    print("Snapshot SHA-256 " + hashlib.sha256(asset).hexdigest())

if __name__ == "__main__":
    main()
