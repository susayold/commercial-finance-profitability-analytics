"""Validate and flatten one exported NovaBite v1 receipt into two BI tables.
Source receipt bytes and their expected digest must come from a reviewed handoff.
This does not recalculate the workbook, identify the signer or approve payment.
"""
import argparse
import hashlib
import json
import math
import re
from datetime import datetime, timedelta
from pathlib import Path

INPUT_SCHEMA = "novabite.review.v1"
OUTPUT_SCHEMA = "novabite.review-bi.v1"
SOURCE = "last-saved calculation with selected consistency checks, not a live recalculation or bank evidence"


def require(condition, explanation):
    if not condition:
        raise ValueError(explanation)


def pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON field: " + key)
        result[key] = value
    return result


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def digest(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def invalid_number(value):
    raise ValueError("nonfinite JSON number: " + value)


def project(raw, expected_sha256):
    file_hash = hashlib.sha256(raw).hexdigest()
    require(digest(expected_sha256) and file_hash == expected_sha256, "source receipt SHA-256 mismatch")
    r = json.loads(raw.decode("utf-8"), object_pairs_hook=pairs, parse_constant=invalid_number)
    require(type(r) is dict and r.get("receipt_schema") == INPUT_SCHEMA, "unsupported receipt; re-export from saved copy")
    required = {"snapshot_id", "exported_utc", "workbook_sha256", "units", "status", "source",
                "attestations", "inventory", "modeled_price", "true_up"}
    require(required <= r.keys(), "incomplete receipt")
    require(nonempty(r["snapshot_id"]) and digest(r["workbook_sha256"]), "invalid snapshot identity")
    require(r["source"] == SOURCE and r["units"] == "VND million", "unsupported basis or units")
    require(r["status"] in ("HOLD", "REVIEW"), "unsupported gate")
    stamp = r["exported_utc"]
    require(isinstance(stamp, str) and re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)", stamp), "expected ISO UTC export timestamp")
    parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    require(parsed.utcoffset() == timedelta(0), "expected UTC")
    for column in ("inventory", "modeled_price", "true_up"):
        value = r[column]
        require(type(value) in (float, int) and math.isfinite(value), "missing, invalid or nonfinite " + column)
    lines = r["attestations"]
    require(type(lines) is list and len(lines) == 7, "expected seven Signoff rows")
    used = set()
    items = set()
    detail = []
    for entry in lines:
        keys = {"sheet_row", "item", "status", "source_revision", "current_key_sha256", "reviewed_key_sha256"}
        require(type(entry) is dict and keys <= entry.keys(), "incomplete attestation")
        row = entry["sheet_row"]
        require(type(row) is int and 5 <= row <= 11 and row not in used, "invalid or duplicate sheet row")
        used.add(row)
        item = entry["item"]
        require(nonempty(item) and item.strip().casefold() not in items, "missing or duplicate item label")
        items.add(item.strip().casefold())
        state, rev, now, old = (entry[x] for x in ("status", "source_revision", "current_key_sha256", "reviewed_key_sha256"))
        require(state in ("OPEN", "OK") and digest(now) and (old is None or digest(old)), "invalid status or evidence fingerprints")
        require(rev is None or isinstance(rev, str), "invalid source revision")
        if state == "OK":
            require(nonempty(rev) and old == now, "OK does not match reviewed evidence revision")
        detail.append(dict(receipt_id=file_hash, signoff_row=row, item=item, line_status=state,
                           source_revision=rev, current_key_sha256=now, reviewed_key_sha256=old))
    opened = sum(line["line_status"] == "OPEN" for line in detail)
    require(r["status"] != "REVIEW" or opened == 0, "REVIEW has open rows")
    header = dict(receipt_id=file_hash, snapshot_id=r["snapshot_id"], workbook_sha256=r["workbook_sha256"],
                  exported_utc=parsed.isoformat(), units=r["units"], gate_status=r["status"],
                  inventory=r["inventory"], modeled_price=r["modeled_price"], true_up=r["true_up"],
                  open_count=opened, payment_authorized=False, source_basis=r["source"])
    return {"schema":OUTPUT_SCHEMA,"receipt_headers":[header],"signoff_lines":sorted(detail,key=lambda x:x["signoff_row"])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path)
    parser.add_argument("new_output", type=Path)
    parser.add_argument("--expect-sha256", required=True)
    args = parser.parse_args()
    try:
        data = project(args.receipt.read_bytes(), args.expect_sha256)
        serialized = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        with args.new_output.open("x", encoding="utf-8") as out:
            out.write(serialized)
    except (ValueError, OSError, OverflowError, RecursionError) as error:
        parser.exit(2, "REJECTED: " + str(error) + "\n")


if __name__ == "__main__":
    main()
