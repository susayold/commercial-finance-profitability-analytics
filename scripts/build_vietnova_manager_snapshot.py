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
import zlib
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

PIN = "617b625703835840dccfde93406c810fe454a0b017f34cde2852cd162c440097"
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

def canonical_payload(value):
    return json.dumps(value, ensure_ascii=False, separators=(",",":"), sort_keys=True).encode("utf8")

def encode(value):
    raw = canonical_payload(value)
    stream = io.BytesIO()
    with gzip.GzipFile(filename="", fileobj=stream, mode="wb", compresslevel=9, mtime=0) as f:
        f.write(raw)
    b64 = base64.b64encode(stream.getvalue()).decode("ascii")
    out = "// Generated by build_vietnova_manager_snapshot.py; do not hand-edit.\n"
    out += "globalThis.VIETNOVA_FY27_SNAPSHOT_GZIP =\n  "
    out += " +\n  ".join(json.dumps(b64[i:i+120]) for i in range(0,len(b64),120))
    return (out+";\n").encode("ascii"), len(raw), len(stream.getvalue())

# Match the single generated assignment without executing JavaScript. Layout may use
# different ASCII whitespace and fragment wrapping; no other code is accepted.
SNAPSHOT_ASSIGNMENT = re.compile(
    rb'// Generated by build_vietnova_manager_snapshot\.py; do not hand-edit\.\r?\n'
    rb'globalThis\.VIETNOVA_FY27_SNAPSHOT_GZIP[ \t\r\n]*=[ \t\r\n]*'
    rb'(?P<parts>"[A-Za-z0-9+/=]+"(?:[ \t\r\n]*\+[ \t\r\n]*"[A-Za-z0-9+/=]+")*)'
    rb'[ \t\r\n]*;[ \t\r\n]*'
)

def check_content(asset, expected):
    match = SNAPSHOT_ASSIGNMENT.fullmatch(asset)
    if match is None:
        raise ValueError("Snapshot must be the single generated ASCII assignment")
    encoded = b"".join(re.findall(rb'"([A-Za-z0-9+/=]+)"', match["parts"]))
    try:
        compressed = base64.b64decode(encoded, validate=True)
    except ValueError as exc:
        raise ValueError("Snapshot has invalid Base64") from exc
    if base64.b64encode(compressed) != encoded:
        raise ValueError("Snapshot has non-canonical Base64")
    try:
        inflater = zlib.decompressobj(16 + zlib.MAX_WBITS)
        actual = inflater.decompress(compressed, len(expected) + 1)
    except zlib.error as exc:
        raise ValueError("Snapshot has invalid gzip") from exc
    if len(actual) > len(expected) or inflater.unconsumed_tail:
        raise ValueError("Snapshot exceeds expected inflated size")
    if not inflater.eof or inflater.unused_data:
        raise ValueError("Snapshot must contain exactly one complete gzip member")
    if actual != expected:
        raise ValueError("Snapshot canonical JSON differs from the pinned workbook")

class ViewerContractParser(HTMLParser):
    """Read only the relevant scripts and links, never run the viewer."""
    def __init__(self, source):
        super().__init__()
        self.anchors = []
        self.script_sources = []
        self.inline_parts = []
        self.in_inline = False
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        # HTML keeps the first duplicate attribute, unlike dict(attrs).
        relevant = {"a": {"href", "download"}, "script": {"src"}}.get(tag, set())
        seen = set()
        for name, _ in attrs:
            if name in relevant and name in seen:
                raise ValueError(f"Duplicate {name} attribute on {tag}")
            seen.add(name)
        attrs = dict(attrs)
        if tag == "base" and "href" in attrs:
            raise ValueError("Workbook view must not use a base URL")
        if tag == "a":
            self.anchors.append(attrs)
        elif tag == "script":
            self.in_inline = "src" not in attrs
            if not self.in_inline:
                self.script_sources.append(attrs["src"])

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_inline = False

    def handle_data(self, data):
        if self.in_inline:
            self.inline_parts.append(data)

def points_to(owner, href, expected):
    if not href:
        return False
    url = urlsplit(href)
    name = unquote(url.path)
    if url.scheme or url.netloc or url.query or url.fragment or not name or name.startswith("/") or "\\" in name:
        return False
    return (owner.parent / name).resolve() == expected.resolve()

def check_web_metadata(doc, workbook, snapshot, viewer=None, manager=None):
    for role, page in (("viewer", viewer), ("manager", manager)):
        if page is None:
            continue
        parsed = ViewerContractParser(page.read_text(encoding="utf8"))
        downloads = [a for a in parsed.anchors if "download" in a]
        if len(downloads) != 1 or downloads[0]["download"] != workbook.name or not points_to(page, downloads[0].get("href"), workbook):
            raise ValueError(f"{page.name}: download must target the pinned FY2027 XLSX")
        if role == "manager":
            if viewer is not None and not any(points_to(page, a.get("href"), viewer) for a in parsed.anchors):
                raise ValueError(f"{page.name}: missing local link to the workbook viewer")
            continue
        if len(parsed.script_sources) != 1 or not points_to(page, parsed.script_sources[0], snapshot):
            raise ValueError(f"{page.name}: viewer must load the local checked snapshot")
        js = "\n".join(parsed.inline_parts)
        pins = re.findall(r'\bconst\s+PIN\s*=\s*"([a-f0-9]{64})"\s*;', js)
        if pins != [doc["sha"]] or not re.search(r'\bdoc\.sha\s*!==\s*PIN\b', js):
            raise ValueError(f"{page.name}: viewer workbook pin differs from the source")
        names = re.findall(r'\bconst\s+NAMES\s*=\s*(\[[^\[\]]*\])\s*;', js)
        if len(names) != 1 or json.loads(names[0]) != [s["name"] for s in doc["sheets"]]:
            raise ValueError(f"{page.name}: viewer sheet names or order differ")
        if not re.search(r'\bdoc\.sheets\.map\(s\s*=>\s*s\.name\)\.join\("\|"\)\s*!==\s*NAMES\.join\("\|"\)', js):
            raise ValueError(f"{page.name}: viewer sheet-order guard is missing")
        for key in ("schema", "bytes", "formulaCount", "missingCacheCount"):
            values = re.findall(rf'\bdoc\.{key}\s*!==\s*(\d+)\b', js)
            if values != [str(doc[key])]:
                raise ValueError(f"{page.name}: viewer {key} guard differs from the source")

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("workbook", type=Path)
    p.add_argument("output", type=Path)
    modes = p.add_mutually_exclusive_group()
    modes.add_argument("--check", action="store_true", help="check the existing snapshot exactly without rewriting")
    modes.add_argument("--check-content", action="store_true", help="check canonical workbook data without comparing compressor bytes")
    p.add_argument("--viewer", type=Path, help="also verify local workbook viewer metadata and links with --check-content")
    p.add_argument("--manager", type=Path, help="also verify the manager's local XLSX and viewer links with --check-content")
    a = p.parse_args()
    if (a.viewer or a.manager) and not a.check_content:
        p.error("--viewer and --manager require --check-content")
    doc = build(a.workbook.read_bytes())
    if a.check_content:
        expected = canonical_payload(doc)
        # Base64 of a stored (uncompressed) gzip is still well below this bound.
        limit = 2 * len(expected) + 4096
        try:
            with a.output.open("rb") as source:
                checked = source.read(limit + 1)
            if len(checked) > limit:
                raise ValueError("Snapshot exceeds expected encoded size")
            check_content(checked, expected)
            check_web_metadata(doc, a.workbook, a.output, a.viewer, a.manager)
        except (OSError, ValueError) as exc:
            raise SystemExit(f"FY27 saved snapshot parity FAILED: {exc}") from exc
        print(f"FY27 saved snapshot parity PASS: {len(doc['sheets'])} sheets, {doc['savedValueCount']} saved values, "
              f"{doc['formulaCount']} formulas, {doc['missingCacheCount']} formulas without cache.")
        print("Canonical JSON SHA-256 " + hashlib.sha256(expected).hexdigest())
        if a.viewer or a.manager:
            print("Checked static local viewer/manager metadata and download links; no spreadsheet recalculation.")
        return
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
