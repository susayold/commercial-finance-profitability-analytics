"""NovaBite synthetic Windows Desktop acceptance witness; no native automation."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import bi_adapter
from export_review import export

SHOCK_ROWS = {5, 6, 7, 9, 11}
ALL_ROWS = set(range(5, 12))
CUTS = {
    "01-baseline": (2950, 26100, -350, "REVIEW", set()),
    "02-stale": (2800, 25950, -500, "HOLD", SHOCK_ROWS),
    "03-reattested": (2800, 25950, -500, "REVIEW", set()),
    "04-linked-key": (2950, 26100, -350, "HOLD", {5}),
}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")


def check(condition, description):
    if not condition:
        raise ValueError(description)


def reject(action, error_text):
    try:
        action()
    except ValueError as err:
        check(error_text in str(err), f"unexpected rejection: {err}")
    else:
        raise ValueError(f"negative check did not reject: {error_text}")


def cuts_assert(bundles):
    """Require observed payables, evidence states, identities and transition deltas."""
    check(list(bundles) == list(CUTS), "unexpected or missing cut labels")
    keys = ("inventory", "modeled_price", "true_up", "gate_status")
    for label, p in bundles.items():
        check(len(p["receipt_headers"]) == 1, f"{label}: expected one header")
        h, lines = p["receipt_headers"][0], p["signoff_lines"]
        check(h["snapshot_id"] == label, f"{label}: unexpected snapshot id")
        check(h["payment_authorized"] is False and h["units"] == "VND million", f"{label}: unsafe unit/authority")
        expected = CUTS[label]
        check(tuple(h[k] for k in keys) == expected[:4], f"{label}: numeric/gate mismatch")
        check({l["signoff_row"] for l in lines} == ALL_ROWS and len(lines) == 7, f"{label}: expected seven uniquely keyed rows")
        check({l["receipt_id"] for l in lines} == {h["receipt_id"]}, f"{label}: foreign row identity")
        check(all("modeled_price" not in l and "true_up" not in l for l in lines), f"{label}: repeated financial facts")
        check({l["signoff_row"] for l in lines if l["line_status"] == "OPEN"} == expected[4]
              and h["open_count"] == len(expected[4]), f"{label}: wrong OPEN rows")
    for field in ("receipt_id", "workbook_sha256"):
        check(len({p["receipt_headers"][0][field] for p in bundles.values()}) == len(CUTS),
              f"reused cut identity: {field}")
    base, stale, renewed, linked = [
        {line["signoff_row"]: line for line in p["signoff_lines"]} for p in bundles.values()
    ]
    def diff(x, y, field):
        return {r for r in ALL_ROWS if x[r][field] != y[r][field]}
    check(diff(base, stale, "current_key_sha256") == SHOCK_ROWS, "wrong inventory dependence")
    check(not diff(base, stale, "reviewed_key_sha256"), "old attestation must be retained through STALE")
    check(diff(base, stale, "source_revision") == SHOCK_ROWS, "source revision changed on wrong rows")
    check(not diff(stale, renewed, "current_key_sha256"), "re-attestation must not edit inputs/metadata")
    check(diff(stale, renewed, "reviewed_key_sha256") == SHOCK_ROWS, "wrong rows re-attested")
    check(not diff(base, linked, "current_key_sha256"), "formula-negative copy edited unrelated input")


def inspect_snapshots(folder, output):
    """Read Excel saves as-is and do not create files unless all validation passes."""
    import io
    import openpyxl

    check(not output.exists(), f"output already exists: {output}")
    all_raw, bundles, receipts = {}, {}, {}
    for label in CUTS:
        raw = (folder / f"{label}.xlsx").read_bytes()
        check(len(raw) > 0, f"{label}: empty workbook")
        all_raw[label] = raw
        raw_receipt = encode(export(raw, label))
        expected_sha = sha(raw_receipt)  # Freeze new output from a trusted local exporter, not arbitrary incoming JSON.
        mapped = bi_adapter.project(raw_receipt, expected_sha)
        check(mapped["receipt_headers"][0]["workbook_sha256"] == sha(raw), f"{label}: workbook identity mismatch")
        receipts[label], bundles[label] = raw_receipt, mapped
    for label in CUTS:
        w = openpyxl.load_workbook(io.BytesIO(all_raw[label]), read_only=True, data_only=False)
        try:
            signed = w["Signoff"]
            for r in range(5, 12):
                cell = signed[f"F{r}"]
                if label == "04-linked-key" and r == 5:
                    check(cell.data_type == "f" and cell.value.upper().replace(" ", "") == "=G5",
                          "04-linked-key must actually use the live formula =G5")
                else:
                    check(cell.data_type != "f" and isinstance(cell.value, str), f"{label}: F{r} not a pasted literal")
        finally:
            w.close()
    cuts_assert(bundles)
    old_digest = sha(receipts["01-baseline"])
    reject(lambda: bi_adapter.project(receipts["02-stale"], old_digest), "SHA-256 mismatch")
    reject(lambda: bi_adapter.project(receipts["01-baseline"] + b" ", old_digest), "SHA-256 mismatch")
    output.mkdir()
    manifest = {"kind": "novaBite-acceptance-local-witness-v1",
                "boundary": "Saved values only. This does not attest Excel/Power BI runtime, user identity or payment.",
                "cuts": {}}
    for label, p in bundles.items():
        h, adapter_raw = p["receipt_headers"][0], encode(p)
        source_name, adapter_name = f"{label}.receipt.json", f"{label}.bi.json"
        (output / source_name).write_bytes(receipts[label])
        (output / adapter_name).write_bytes(adapter_raw)
        manifest["cuts"][label] = dict(receipt=source_name, adapter=adapter_name,
            receipt_id=h["receipt_id"], workbook_sha256=h["workbook_sha256"],
            adapter_sha256=sha(adapter_raw), gate=h["gate_status"], payment_authorized=h["payment_authorized"],
            modeled_price=h["modeled_price"], true_up=h["true_up"], open_count=h["open_count"])
    (output / "frozen-identities.json").write_bytes(encode(manifest))
    print("PASS: saved workbook cuts, exact transitions, receipt linkage and digest negatives.")
    print("Native desktop execution and final evidence review must be observed separately.")


def verify_selections(workbooks, exports, trusted_manifest):
    """Read a separately archived manifest; do not trust an adjacent manifest by default."""
    pins = json.loads(trusted_manifest.read_bytes())["cuts"]
    bundles = {}
    for label in CUTS:
        pin = pins[label]
        receipt = (exports / f"{label}.receipt.json").read_bytes()
        adapter_raw = (exports / f"{label}.bi.json").read_bytes()
        wb = (workbooks / f"{label}.xlsx").read_bytes()
        check(sha(wb) == pin["workbook_sha256"], f"{label}: wrong workbook bytes")
        check(sha(adapter_raw) == pin["adapter_sha256"], f"{label}: wrong projection bytes")
        projected = bi_adapter.project(receipt, pin["receipt_id"])
        check(projected["receipt_headers"][0]["workbook_sha256"] == sha(wb), f"{label}: foreign workbook bound to receipt")
        check(json.loads(adapter_raw) == projected, f"{label}: stored adapter differs from selected receipt projection")
        bundles[label] = projected
    cuts_assert(bundles)
    print("PASS: all saved workbook, source receipt and projection bytes match separately retained identities.")


def self_test():
    """Check the witness logic using the existing synthetic exporter/adapter suite."""
    import copy
    import unittest
    import test_bi_adapter as synthetic

    if not unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromModule(synthetic)
    ).wasSuccessful():
        raise ValueError("existing adapter/exporter unit tests failed")

    linked = synthetic.receipt("04-linked-key")
    linked["status"] = "HOLD"
    linked["attestations"][0]["status"] = "OPEN"
    states = {
        "01-baseline": synthetic.receipt("01-baseline"),
        "02-stale": synthetic.receipt("02-stale", changed=True),
        "03-reattested": synthetic.receipt("03-reattested", changed=True, renewed=True),
        "04-linked-key": linked,
    }
    bundles = {label: synthetic.pack(raw) for label, raw in states.items()}
    cuts_assert(bundles)
    for label, path, row, value, pattern in (
        ("02-stale", "receipt_headers", 0, {"gate_status": "REVIEW"}, "numeric/gate mismatch"),
        ("02-stale", "signoff_lines", 0, {"receipt_id": "not-the-cut"}, "foreign row identity"),
        ("03-reattested", "signoff_lines", 0, {"current_key_sha256": "0" * 64}, "re-attestation must not edit"),
        ("04-linked-key", "receipt_headers", 0, {"payment_authorized": True}, "unsafe unit/authority"),
    ):
        bad = copy.deepcopy(bundles)
        bad[label][path][row].update(value)
        reject(lambda: cuts_assert(bad), pattern)
    older = encode(states["01-baseline"])
    reject(lambda: bi_adapter.project(encode(states["02-stale"]), sha(older)), "SHA-256 mismatch")
    print("PASS: portable synthetic witness, exact cuts and negative contracts; no Excel/Power BI run.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_subparsers(dest="command", required=True)
    mode.add_parser("self-test")
    inspect = mode.add_parser("inspect", help="inspect saved copies and create a new receipt folder")
    inspect.add_argument("workbooks", type=Path)
    inspect.add_argument("new_output", type=Path)
    verify = mode.add_parser("verify", help="verify against a trusted, separately archived manifest")
    for name in ("workbooks", "exports", "trusted_manifest"):
        verify.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        if args.command == "self-test":
            self_test()
        elif args.command == "inspect":
            inspect_snapshots(args.workbooks, args.new_output)
        else:
            verify_selections(args.workbooks, args.exports, args.trusted_manifest)
    except (ValueError, KeyError, OSError) as err:
        print(f"REJECTED: {err}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
