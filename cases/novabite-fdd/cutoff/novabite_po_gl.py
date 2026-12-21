#!/usr/bin/env python3
"""Synthetic multi-obligation PO-to-GL cutoff gate for NovaBite.

Standard library only. Scope: independently attested selected obligations and
marked closing GL balances, not the entire vendor population or a live deal.
Amounts are integer VND millions. One canonical GL balance per economic
liability in this narrowly scoped exercise; unsupported splits stay OPEN.
A shared GL balance can be allocated across distinct, evidenced PO lines.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import json
import sys
import unittest

from novabite_ap_grni import matched_fixture, require_confirmed_reference, review_match
from novabite_inventory_close import (
    EVIDENCE_CLASS, InvalidEvidence, calculate, event, load_fixture_json, lot, require_int,
    require_text, stamp,
)

BUCKETS = {
    "OPERATING_AP": ("included_in_base_trade_ap", "trade_payable"),
    "OPERATING_GRNI": ("included_in_base_grni", "operating_accruals"),
    "DEBT_LIKE": ("included_in_base_debt_like", "debt_like_capex"),
    "SELLER_FEES": ("included_in_base_seller_fees", "seller_fees"),
}

def batch_fixture():
    a = matched_fixture()
    closing = a["closing"]
    second_lot = lot("CUTOFF-02",0,5,post_close=[event("CUTOFF02-IN","09:15",5)])
    closing["lots"].append(second_lot)
    p1 = a["purchase"]
    p1["included_in_base_grni"] = 0
    bank_ref = "SIM-BANK-REMITTANCE-150"
    p1["post_close_ledger"][1]["support"] = bank_ref
    p1["supplier_id"] = "SIM-VENDOR-LEGAL-873"
    q1 = deepcopy(p1)
    q2 = deepcopy(p1)
    q2["po_line_id"] = "SIM-PO-CUTOFF-08-LINE-01"
    q2["lot_key"] = ["CUTOFF-02","L1","WH01"]
    q2["warehouse_event_id"] = "CUTOFF02-IN"
    q2["units"] = 5
    q2["invoice_value"] = 50
    q2["included_in_base_grni"] = 50
    q2["evidence"] = {k: f"{v}-PO08" for k,v in q2["evidence"].items()}
    for line in q2["post_close_ledger"]:
        line["id"] += "-PO08"
        if line["kind"] == "INVOICE_RECLASS":
            line.update(ap_delta=50,grni_delta=-50,support=q2["evidence"]["invoice"])
        else:
            line.update(ap_delta=-50,support=bank_ref)
    cutoff = closing["cutoff"]
    return {
        "evidence_class": EVIDENCE_CLASS,
        "scope_label": "New synthetic two-PO example; no inference about original inventory adjustment",
        "closing": closing,
        "assumed_historical_buyer_ebitda_vnd_m": a["assumed_historical_buyer_ebitda_vnd_m"],
        "qoe_close_adjustments": [],
        "population_manifest": {
            "as_of": cutoff, "coverage_state": "COMPLETE_FOR_SYNTHETIC_SCOPE",
            "po_control_evidence": "SIM-INDEPENDENT-PO-REGISTER-2026-01",
            "gl_control_evidence": "SIM-INDEPENDENT-SCOPED-CLOSING-GL-2026-01",
            "bank_control_evidence":"SIM-INDEPENDENT-SCOPED-REMITTANCE-REGISTER-2026-02",
            "expected_bank_remittances":[{"id":bank_ref,"bank_account_id":"SIM-BANK-ACCOUNT-A",
                "payee_supplier_id":"SIM-VENDOR-LEGAL-873","bank_debit":150,"value_at":"2026-02-02T09:00:00+07:00",
                "evidence":"SIM-BANK-STATEMENT-2026-02-02-L009"}],
            "expected_po_gl_allocations":[{"po_line_id":q2["po_line_id"],"gl_line_id":"SIM-CLOSING-GRNI-501","amount":50,
                "evidence":"SIM-SUPPLIER-BALANCE-501-ALLOCATION-B"}],
            "expected_remittance_applications":[
                {"po_line_id":q1["po_line_id"],"remittance_id":bank_ref,"amount":100},
                {"po_line_id":q2["po_line_id"],"remittance_id":bank_ref,"amount":50},
            ],
            "expected_po_lines": [
                {"id":q["po_line_id"],"supplier_id":q["supplier_id"],"lot_key":q["lot_key"],"po_value":q["units"]*q["po_unit_cost"]}
                for q in (q1,q2)
            ],
            "expected_gl_lines": [
                {"id":"SIM-CLOSING-GRNI-501","liability_id":"SIM-VENDOR-OPEN-BALANCE-501",
                 "bucket":"OPERATING_GRNI","balance":50}
            ],
            "gl_bucket_totals": {"OPERATING_AP":0,"OPERATING_GRNI":50,"DEBT_LIKE":0,"SELLER_FEES":0},
        },
        "matched_purchases": [q1,q2],
        "closing_gl": [
            {"id":"SIM-CLOSING-GRNI-501","liability_id":"SIM-VENDOR-OPEN-BALANCE-501","as_of":cutoff,
             "bucket":"OPERATING_GRNI","balance":50,"evidence":"SIM-CLOSING-GL-ROW-501"}
        ],
        "po_gl_allocations": [
            {"po_line_id":q2["po_line_id"],"gl_line_id":"SIM-CLOSING-GRNI-501","amount":50,
             "evidence":"SIM-SUPPLIER-BALANCE-501-ALLOCATION-B"},
        ],
        "independent_bank_remittances": [
            {"id":bank_ref,"bank_account_id":"SIM-BANK-ACCOUNT-A","payee_supplier_id":"SIM-VENDOR-LEGAL-873","bank_debit":150,
             "value_at":"2026-02-02T09:00:00+07:00","evidence":"SIM-BANK-STATEMENT-2026-02-02-L009"}
        ],
    }

AMOUNT_UNIT = "VND million"

def require_amount_unit(obj, label):
    # Optional input basis, not the denomination of an underlying transaction.
    if isinstance(obj, dict) and "amount_unit" in obj and obj["amount_unit"] != AMOUNT_UNIT:
        raise InvalidEvidence(f"{label}: amount_unit must be {AMOUNT_UNIT!r} for normalized numeric amounts")

def records(obj,key):
    value = obj.get(key)
    if not isinstance(value,list) or any(not isinstance(v,dict) for v in value):
        raise InvalidEvidence(f"expected a structured {key} list")
    for i, row in enumerate(value):
        require_amount_unit(row, f"{key}[{i}]")
    return value

def record_key(row,key):
    value = require_text(row,key)
    if value != value.strip():
        raise InvalidEvidence(f"noncanonical identity {key}: {value!r}")
    return value

def proof_key(row, key, context):
    require_confirmed_reference(row, key, context)
    return record_key(row, key)

def keyed(rows,key):
    values = {}
    for row in rows:
        identity = record_key(row,key)
        if identity in values:
            raise InvalidEvidence(f"duplicate {key}: {identity}")
        values[identity] = row
    return values

def exact_population(actual,expected,name):
    missing = sorted(set(expected)-set(actual))
    extra = sorted(set(actual)-set(expected))
    if missing or extra:
        raise InvalidEvidence(f"{name} population mismatch; missing={missing}, extra={extra}")

def distinct_lot_key(row, field):
    k = row.get(field)
    if not isinstance(k,list) or len(k)!=3 or any(not isinstance(x,str) or not x or x.strip()!=x for x in k):
        raise InvalidEvidence(f"missing canonical SKU / lot / location in {field}")
    return tuple(k)

def reconcile(request):
    if not isinstance(request,dict) or request.get("evidence_class") != EVIDENCE_CLASS:
        raise InvalidEvidence("expected an explicitly synthetic batch")
    require_amount_unit(request, "batch")
    closing = request.get("closing")
    if not isinstance(closing,dict):
        raise InvalidEvidence("base closing fixture missing")
    require_amount_unit(closing, "base closing")
    for key in ("seller_other_close", "buyer_other_close"):
        require_amount_unit(closing.get(key), f"closing.{key}")
    lots = closing.get("lots")
    if isinstance(lots, list):
        for i, lot in enumerate(lots):
            require_amount_unit(lot, f"closing.lots[{i}]")
    cutoff = stamp(closing,"cutoff")
    manifest = request.get("population_manifest")
    if not isinstance(manifest,dict) or manifest.get("coverage_state") != "COMPLETE_FOR_SYNTHETIC_SCOPE":
        raise InvalidEvidence("missing or incomplete independent PO/GL population manifest")
    require_amount_unit(manifest, "population manifest")
    if stamp(manifest,"as_of") != cutoff:
        raise InvalidEvidence("manifest uses a different cutoff")
    po_control = proof_key(manifest, "po_control_evidence", "population manifest")
    gl_control = proof_key(manifest, "gl_control_evidence", "population manifest")
    bank_control = proof_key(manifest, "bank_control_evidence", "population manifest")
    if len({po_control,gl_control,bank_control})!=3:
        raise InvalidEvidence("independent PO, closing GL, and remittance controls need distinct evidence IDs")
    expected_po = keyed(records(manifest,"expected_po_lines"),"id")
    expected_gl = keyed(records(manifest,"expected_gl_lines"),"id")
    if not expected_po:
        raise InvalidEvidence("at least one independently scoped PO line is required")
    purchases = keyed(records(request,"matched_purchases"),"po_line_id")
    gl_lines = keyed(records(request,"closing_gl"),"id")
    exact_population(purchases,expected_po,"PO")
    exact_population(gl_lines,expected_gl,"GL")
    controls = manifest.get("gl_bucket_totals")
    if not isinstance(controls,dict) or set(controls)!=set(BUCKETS):
        raise InvalidEvidence("all GL bucket totals, including supported zeros, are required")
    balances = {k:0 for k in BUCKETS}
    seen_liabilities, seen_gl_evidence = set(), set()
    for line_id,g in gl_lines.items():
        e=expected_gl[line_id]
        liability=record_key(g,"liability_id")
        if liability in seen_liabilities:
            raise InvalidEvidence(f"same liability appears on multiple closing GL rows: {liability}")
        seen_liabilities.add(liability)
        if stamp(g,"as_of") != cutoff:
            raise InvalidEvidence(f"GL line {line_id} uses a different cutoff")
        # Undated expected rows already inherit the checked population manifest date.
        if "as_of" in e and stamp(e,"as_of") != cutoff:
            raise InvalidEvidence(f"independent GL line {line_id} uses a different cutoff")
        bucket = record_key(g,"bucket")
        if bucket not in BUCKETS:
            raise InvalidEvidence(f"unclassified GL balance {line_id}: {bucket}")
        v = require_int(g,"balance")
        if liability!=record_key(e,"liability_id") or bucket!=record_key(e,"bucket") or v!=require_int(e,"balance"):
            raise InvalidEvidence(f"GL line does not match independent balance control: {line_id}")
        evidence_id = proof_key(g, "evidence", f"closing GL line {line_id}")
        if evidence_id in seen_gl_evidence:
            raise InvalidEvidence(f"duplicate GL balance evidence line: {evidence_id}")
        seen_gl_evidence.add(evidence_id)
        balances[bucket]+=v
    base_buy = closing.get("buyer_other_close")
    if not isinstance(base_buy,dict):
        raise InvalidEvidence("base buyer closing balances missing")
    for bucket, (p_key, closing_key) in BUCKETS.items():
        if balances[bucket] != require_int(controls,bucket):
            raise InvalidEvidence(f"GL bucket subtotal fails control: {bucket}")
        if balances[bucket] > require_int(base_buy,closing_key):
            raise InvalidEvidence(f"scoped GL allocations exceed base statement balance: {bucket}")

    allocated = {p:{b:0 for b in BUCKETS} for p in purchases}
    gl_alloc_totals = {k:0 for k in gl_lines}
    manifest_alloc = {}
    for a in records(manifest,"expected_po_gl_allocations"):
        akey=(record_key(a,"po_line_id"),record_key(a,"gl_line_id"))
        if akey in manifest_alloc:
            raise InvalidEvidence(f"duplicate independent PO–GL allocation: {akey}")
        evidence = proof_key(a, "evidence", f"independent PO–GL allocation {akey}")
        manifest_alloc[akey] = (require_int(a, "amount"), evidence)
    actual_alloc = {}
    pair_ids, allocation_evidence = set(), set()
    for a in records(request,"po_gl_allocations"):
        po_id = record_key(a,"po_line_id")
        gl_id = record_key(a,"gl_line_id")
        if po_id not in purchases or gl_id not in gl_lines:
            raise InvalidEvidence(f"unmatched PO or GL allocation: {po_id} / {gl_id}")
        key=(po_id,gl_id)
        if key in pair_ids:
            raise InvalidEvidence(f"duplicate PO-to-GL allocation: {po_id} / {gl_id}")
        pair_ids.add(key)
        a_evidence = proof_key(a, "evidence", f"PO–GL allocation {key}")
        if a_evidence in allocation_evidence:
            raise InvalidEvidence(f"duplicate PO-to-GL allocation evidence: {a_evidence}")
        allocation_evidence.add(a_evidence)
        amount = require_int(a,"amount")
        if amount <= 0:
            raise InvalidEvidence(f"zero allocation for {po_id} / {gl_id}; record supported zeros only in controls")
        actual_alloc[key]=(amount,a_evidence)
        allocated[po_id][gl_lines[gl_id]["bucket"]]+=amount
        gl_alloc_totals[gl_id]+=amount
    for gl_id, real_total in gl_alloc_totals.items():
        if real_total != require_int(gl_lines[gl_id],"balance"):
            raise InvalidEvidence(f"under/over allocated GL liability: {gl_id}")
    if actual_alloc != manifest_alloc:
        raise InvalidEvidence("PO–GL assignments, amounts or evidence do not match independent allocation manifest")
    # One scoped liability can cover multiple PO lines, but not multiple legal suppliers.
    supplier_by_gl = {}
    for po_id, gl_id in actual_alloc:
        supplier = record_key(expected_po[po_id], "supplier_id")
        if supplier_by_gl.setdefault(gl_id, supplier) != supplier:
            raise InvalidEvidence(f"one closing GL liability cannot span multiple legal suppliers: {gl_id}")

    bank = keyed(records(request,"independent_bank_remittances"),"id")
    expected_bank=keyed(records(manifest,"expected_bank_remittances"),"id")
    exact_population(bank,expected_bank,"bank remittance")
    bank_splits = {bank_id:0 for bank_id in bank}
    manifest_cash_applications={}
    for a in records(manifest,"expected_remittance_applications"):
        akey=(record_key(a,"po_line_id"),record_key(a,"remittance_id"))
        if akey in manifest_cash_applications:
            raise InvalidEvidence(f"duplicate independently expected remittance application: {akey}")
        manifest_cash_applications[akey]=require_int(a,"amount")
    actual_cash_applications={}
    used_bank_lines=set()
    for bank_id,transfer in bank.items():
        expected=expected_bank[bank_id]
        evidence = proof_key(transfer, "evidence", f"bank remittance {bank_id}")
        expected_evidence = proof_key(expected, "evidence", f"independent bank remittance control {bank_id}")
        if (record_key(transfer,"bank_account_id")!=record_key(expected,"bank_account_id") or
            stamp(transfer,"value_at")!=stamp(expected,"value_at") or
            record_key(transfer,"payee_supplier_id")!=record_key(expected,"payee_supplier_id") or
            evidence != expected_evidence or
            require_int(transfer,"bank_debit")!=require_int(expected,"bank_debit")):
            raise InvalidEvidence(f"bank statement line does not match independent remittance control: {bank_id}")
        bank_line = (record_key(transfer, "bank_account_id"), evidence)
        if bank_line in used_bank_lines:
            raise InvalidEvidence(f"same independent bank statement line repeated: {bank_line}")
        used_bank_lines.add(bank_line)
        if stamp(transfer,"value_at") <= cutoff or require_int(transfer,"bank_debit") <= 0:
            raise InvalidEvidence("bank statement line requires a positive post-close remittance")
    # A bad shared source belongs to the base close, not whichever PO is listed first.
    try:
        starting = calculate(closing)
    except InvalidEvidence as exc:
        raise InvalidEvidence(f"base closing: {exc}") from exc
    seen_lots, seen_events, seen_journals = set(),set(),set()
    seen_invoice_proof, seen_grn_proof = set(),set()
    qoe = require_int(request,"assumed_historical_buyer_ebitda_vnd_m")
    qoe_proposals = records(request,"qoe_close_adjustments")
    transformed = []
    for po_id,p in purchases.items():
        require_amount_unit(p.get("snapshot"), f"{po_id}.snapshot")
        e = expected_po[po_id]
        supplier=record_key(p,"supplier_id")
        if supplier!=record_key(e,"supplier_id"):
            raise InvalidEvidence(f"PO vendor identity does not match independent register: {po_id}")
        lot_key = distinct_lot_key(p,"lot_key")
        if lot_key in seen_lots:
            raise InvalidEvidence(f"duplicate affected stock lot: {lot_key}")
        seen_lots.add(lot_key)
        acquisition_event = record_key(p,"warehouse_event_id")
        if acquisition_event in seen_events:
            raise InvalidEvidence(f"duplicate warehouse evidence event: {acquisition_event}")
        seen_events.add(acquisition_event)
        if lot_key != distinct_lot_key(e,"lot_key"):
            raise InvalidEvidence(f"PO matches the wrong scoped stock lot: {po_id}")
        if require_int(p,"units")*require_int(p,"po_unit_cost") != require_int(e,"po_value"):
            raise InvalidEvidence(f"PO amount does not match independent control: {po_id}")
        proof = p.get("evidence")
        if not isinstance(proof,dict):
            raise InvalidEvidence(f"{po_id}: purchase evidence map missing")
        grn = record_key(proof,"goods_receipt")
        if grn in seen_grn_proof:
            raise InvalidEvidence(f"shared GRN evidence needs independently identified receipt lines: {grn}")
        seen_grn_proof.add(grn)
        if p.get("invoice_status") == "POSTED_BY_SNAPSHOT":
            invoice = record_key(proof,"invoice")
            if invoice in seen_invoice_proof:
                raise InvalidEvidence(f"shared invoice evidence needs independently identified invoice lines: {invoice}")
            seen_invoice_proof.add(invoice)
        for posting in records(p,"post_close_ledger"):
            jid = record_key(posting,"id")
            if jid in seen_journals:
                raise InvalidEvidence(f"duplicate ledger posting across PO lines: {jid}")
            seen_journals.add(jid)
            if posting.get("kind")=="PAYMENT":
                remittance=record_key(posting,"support")
                if remittance not in bank:
                    raise InvalidEvidence(f"supplier payment has no independently matched bank remittance: {remittance}")
                if supplier!=record_key(bank[remittance],"payee_supplier_id"):
                    raise InvalidEvidence(f"bank remittance payee does not match PO vendor: {po_id} / {remittance}")
                if stamp(posting,"at")!=stamp(bank[remittance],"value_at"):
                    raise InvalidEvidence(f"supplier posting date differs from bank remittance: {remittance}")
                debit=-require_int(posting,"ap_delta",signed=True)
                if debit<=0:
                    raise InvalidEvidence(f"invalid supplier payment debit: {jid}")
                bank_splits[remittance]+=debit
                pay_key=(po_id,remittance)
                actual_cash_applications[pay_key]=actual_cash_applications.get(pay_key,0)+debit
        for bucket,(p_key,_) in BUCKETS.items():
            if require_int(p,p_key) != allocated[po_id][bucket]:
                raise InvalidEvidence(f"claimed prior coverage disagrees with matched GL allocation: {po_id} / {bucket}")
        sub = review_match({
            "evidence_class":EVIDENCE_CLASS,"closing":closing,"purchase":p,
            "assumed_historical_buyer_ebitda_vnd_m":qoe,"qoe_close_adjustments":qoe_proposals,
        })
        if sub["status"]!="RECONCILED_IN_TRAINING_ONLY":
            raise InvalidEvidence(f"{po_id}: {sub.get('exception','matched purchase needs review')}")
        transformed.append(sub)

    for bank_id, allocated_debit in bank_splits.items():
        if allocated_debit!=require_int(bank[bank_id],"bank_debit"):
            raise InvalidEvidence(f"bank remittance allocations do not equal independent debit: {bank_id}")
    if actual_cash_applications != manifest_cash_applications:
        raise InvalidEvidence("payment applications do not tie to independent PO-level remittance allocations")

    # Aggregate verified deltas on the original comparison exactly once.
    # Add only the verified per-PO deltas, never their standalone payments.
    aggregate_stock = sum(s["inventory_delta"] for s in transformed)
    incremental_ap = sum(s["purchase_liability"]["incremental_ap"] for s in transformed)
    incremental_grni = sum(s["purchase_liability"]["incremental_grni"] for s in transformed)
    net = aggregate_stock-incremental_ap-incremental_grni
    if net!=sum(s["buyer_payment_delta"] for s in transformed):
        raise InvalidEvidence("verified PO components do not reconcile to the aggregate NWC delta")
    buyer = starting["buyer"]["cash_payment"] + net
    seller = starting["seller"]["cash_payment"]
    return {
        "status":"RECONCILED_IN_TRAINING_ONLY","evidence_class":EVIDENCE_CLASS,
        "amount_unit":AMOUNT_UNIT,"scoped_po_lines":len(transformed),"scoped_gl_lines":len(gl_lines),
        "scoped_gl_totals":balances,"verified_remittance_splits":bank_splits,"incremental_inventory":aggregate_stock,
        "incremental_ap":incremental_ap,"incremental_grni":incremental_grni,"nwc_delta":net,
        "baseline_buyer_cash_payment":starting["buyer"]["cash_payment"],"seller_cash_payment":seller,
        "buyer_cash_payment":buyer,"true_up":buyer-seller,
        "historical_buyer_ebitda_unchanged":qoe,"detail":transformed,
        "scope":"Separate synthetic scope. Does not establish the original closing adjustment or grant price approval.",
    }

def review(request):
    try:
        return reconcile(request)
    except (InvalidEvidence,ValueError,TypeError,KeyError,AttributeError) as exc:
        return {
            "status":"OPEN","evidence_class":EVIDENCE_CLASS,"exception":str(exc),
            "nwc_delta":None,"buyer_cash_payment":None,"true_up":None,
        }

class Regression(unittest.TestCase):
    def setUp(self):
        self.f=batch_fixture()

    def assert_open(self,pattern):
        result=review(self.f)
        self.assertEqual((result["status"],result["buyer_cash_payment"],result["true_up"]),("OPEN",None,None))
        self.assertRegex(result["exception"],pattern)

    def test_requested_two_PO_baseline(self):
        r=review(self.f)
        self.assertEqual((r["scoped_po_lines"],r["scoped_gl_lines"],r["incremental_inventory"],
                          r["incremental_ap"],r["incremental_grni"],r["nwc_delta"],r["buyer_cash_payment"],r["true_up"]),
                         (2,1,150,0,100,50,26150,-300))
        self.assertEqual(r["historical_buyer_ebitda_unchanged"],3650)
        self.assertEqual(r["seller_cash_payment"],26450)
        self.assertEqual(r["verified_remittance_splits"],{"SIM-BANK-REMITTANCE-150":150})

    def test_bad_base_amount_names_its_lot_instead_of_first_po(self):
        a, b = self.f["matched_purchases"]
        lot_b = next(x for x in self.f["closing"]["lots"]
                     if [x[k] for k in ("sku", "lot", "location")] == b["lot_key"])
        for invalid in ("0", 1.25):
            with self.subTest(nrv=invalid):
                lot_b["buyer_nrv_per_unit"] = invalid
                r = review(self.f)
                self.assertEqual((r["status"], r["nwc_delta"], r["buyer_cash_payment"], r["true_up"]),
                                 ("OPEN", None, None, None))
                self.assertIn(f"base closing: inventory lot {tuple(b['lot_key'])}", r["exception"])
                self.assertIn("buyer_nrv_per_unit", r["exception"])
                self.assertNotIn(a["po_line_id"], r["exception"])
        lot_b["buyer_nrv_per_unit"] = 0
        r = review(self.f)
        self.assertEqual((r["status"], r["nwc_delta"], r["buyer_cash_payment"], r["true_up"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 0, 26100, -350))

    def test_bad_base_lot_structure_keeps_a_shared_source_diagnostic(self):
        a, b = self.f["matched_purchases"]
        idx_b = next(i for i, x in enumerate(self.f["closing"]["lots"])
                     if [x[k] for k in ("sku", "lot", "location")] == b["lot_key"])
        for field, invalid, expected in (
            ("post_close", {}, "provide movement list"),
            ("post_close", [False], "inventory movement rows must be objects"),
            ("lot", False, "inventory lot rows must be objects"),
        ):
            with self.subTest(field=field, invalid=invalid):
                f = deepcopy(self.f)
                if field == "lot":
                    f["closing"]["lots"][idx_b] = invalid
                else:
                    f["closing"]["lots"][idx_b][field] = invalid
                r = review(f)
                self.assertEqual((r["status"], r["nwc_delta"], r["buyer_cash_payment"], r["true_up"]),
                                 ("OPEN", None, None, None))
                self.assertIn("base closing: ", r["exception"])
                self.assertIn(expected, r["exception"])
                self.assertNotIn(a["po_line_id"], r["exception"])
                self.assertNotIn("has no attribute", r["exception"])
                if field == "post_close":
                    self.assertIn(str(tuple(b["lot_key"])), r["exception"])

    def test_same_sku_and_lot_can_match_distinct_locations(self):
        a, b = self.f["matched_purchases"]
        lot_b = next(x for x in self.f["closing"]["lots"]
                     if [x[k] for k in ("sku", "lot", "location")] == b["lot_key"])
        lot_b.update(sku=a["lot_key"][0], lot=a["lot_key"][1], location="WH02")
        b["lot_key"] = [lot_b[k] for k in ("sku", "lot", "location")]
        expected_b = next(x for x in self.f["population_manifest"]["expected_po_lines"]
                          if x["id"] == b["po_line_id"])
        expected_b["lot_key"] = b["lot_key"].copy()
        r = review(self.f)
        self.assertEqual((r["status"], r["nwc_delta"], r["buyer_cash_payment"], r["true_up"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 50, 26150, -300))
        expected_b["lot_key"][-1] = "WH03"
        bad = review(self.f)
        self.assertEqual((bad["status"], bad["nwc_delta"], bad["buyer_cash_payment"], bad["true_up"]),
                         ("OPEN", None, None, None))
        self.assertIn(f"PO matches the wrong scoped stock lot: {b['po_line_id']}", bad["exception"])

    def test_in_transit_receipt_must_be_no_later_than_its_own_physical_count(self):
        for receipt_at in ("2026-02-01T08:45:00+07:00", "2026-02-01T05:00:00Z"):
            with self.subTest(receipt_at=receipt_at):
                f = deepcopy(self.f)
                b = f["matched_purchases"][1]
                b["physical_receipt_at"] = receipt_at
                b["evidence"]["owned_in_transit"] = "SIM-BOL08"
                # An earlier count of an unrelated lot is not a limit for PO B.
                unrelated = next(row for row in f["closing"]["lots"] if row["sku"] == "NRV")
                unrelated["count_at"] = "2026-02-01T08:00:00+07:00"
                result = review(f)
                self.assertEqual((result["status"], result["nwc_delta"],
                                  result["buyer_cash_payment"], result["true_up"]),
                                 ("RECONCILED_IN_TRAINING_ONLY", 50, 26150, -300))
                self.assertEqual(result["detail"][1]["inventory_reason"], "OWNED_IN_TRANSIT")

        b = self.f["matched_purchases"][1]
        b["physical_receipt_at"] = "2026-02-01T05:00:01Z"  # WH01 count: 12:00:00 local time.
        b["evidence"]["owned_in_transit"] = "SIM-BOL08"
        result = review(self.f)
        self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                          result["true_up"]), ("OPEN", None, None, None))
        self.assertIn("physical receipt is after the matched lot/location count", result["exception"])

    def test_required_independent_proof_cannot_be_open(self):
        manifest = "population_manifest"
        paths = [
            ((manifest, "po_control_evidence"), "SIM-OPEN-PO-CONTROL"),
            ((manifest, "gl_control_evidence"), "SIM-OPEN-GL-CONTROL"),
            ((manifest, "bank_control_evidence"), "SIM-OPEN-BANK-CONTROL"),
            (("closing_gl", 0, "evidence"), "OPEN-001"),
            ((manifest, "expected_po_gl_allocations", 0, "evidence"), "SIM-OPEN-ALLOCATION"),
            (("po_gl_allocations", 0, "evidence"), "SIM-OPEN-ALLOCATION"),
            ((manifest, "expected_bank_remittances", 0, "evidence"), "SIM-OPEN-BANK-ROW"),
            (("independent_bank_remittances", 0, "evidence"), "SIM-OPEN-BANK-ROW"),
        ]

        def set_proof(fixture, path, value):
            node = fixture
            for part in path[:-1]:
                node = node[part]
            node[path[-1]] = value

        supported = deepcopy(self.f)
        for path, reference in paths:
            for placeholder in ("OPEN", "oPeN", "  OpEn\t"):
                with self.subTest(path=path, placeholder=placeholder):
                    f = deepcopy(self.f)
                    set_proof(f, path, placeholder)
                    result = review(f)
                    self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                      result["true_up"]), ("OPEN", None, None, None))
                    self.assertIn(f"{path[-1]} evidence is OPEN", result["exception"])
            set_proof(supported, path, reference)
        self.assertEqual(review(supported), review(self.f))

    def test_explicit_conflicting_amount_basis_withholds_amounts(self):
        paths = [
            (), ("closing",), ("population_manifest",),
            ("matched_purchases", 1), ("closing_gl", 0), ("po_gl_allocations", 0),
            ("independent_bank_remittances", 0),
            ("population_manifest", "expected_po_lines", 1),
            ("population_manifest", "expected_gl_lines", 0),
            ("population_manifest", "expected_po_gl_allocations", 0),
            ("population_manifest", "expected_bank_remittances", 0),
            ("population_manifest", "expected_remittance_applications", 0),
            ("matched_purchases", 1, "post_close_ledger", 0),
        ]
        for path in paths:
            for declared in ("USD million", "EUR million", "VND", None, 1):
                with self.subTest(path=path, declared=declared):
                    f = deepcopy(self.f)
                    node = f
                    for part in path:
                        node = node[part]
                    node["amount_unit"] = declared
                    result = review(f)
                    self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                      result["true_up"]), ("OPEN", None, None, None))
                    self.assertIn("amount_unit must be 'VND million'", result["exception"])

    def test_explicit_vnd_basis_does_not_reinterpret_source_currency(self):
        baseline = review(self.f)
        self.f["amount_unit"] = self.f["closing"]["amount_unit"] = AMOUNT_UNIT
        self.f["population_manifest"]["amount_unit"] = AMOUNT_UNIT
        self.f["matched_purchases"][1].update(amount_unit=AMOUNT_UNIT, currency="USD")
        self.f["closing_gl"][0].update(amount_unit=AMOUNT_UNIT, currency="USD")
        self.f["independent_bank_remittances"][0].update(amount_unit=AMOUNT_UNIT, currency="EUR")
        self.assertEqual(review(self.f), baseline)

    def test_conflicting_basis_in_direct_nested_money_maps_withholds_batch(self):
        paths = [
            (("closing", "seller_other_close"), "closing.seller_other_close"),
            (("closing", "buyer_other_close"), "closing.buyer_other_close"),
            (("closing", "lots", 0), "closing.lots[0]"),
            (("closing", "lots", 4), "closing.lots[4]"),
            (("matched_purchases", 1, "snapshot"), "SIM-PO-CUTOFF-08-LINE-01.snapshot"),
        ]
        for path, label in paths:
            for invalid in ("USD million", "EUR million", None):
                with self.subTest(path=path, invalid=invalid):
                    f = deepcopy(self.f)
                    node = f
                    for part in path:
                        node = node[part]
                    node["amount_unit"] = invalid
                    result = review(f)
                    self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                      result["true_up"]), ("OPEN", None, None, None))
                    self.assertIn(f"{label}: amount_unit must be 'VND million'", result["exception"])

    def test_nested_vnd_amount_basis_does_not_scan_provenance_or_quantities(self):
        baseline = review(self.f)
        closing = self.f["closing"]
        for key in ("seller_other_close", "buyer_other_close"):
            closing[key]["amount_unit"] = AMOUNT_UNIT
        for lot in closing["lots"]:
            lot["amount_unit"] = AMOUNT_UNIT
        for p in self.f["matched_purchases"]:
            p["snapshot"]["amount_unit"] = AMOUNT_UNIT
        # These child objects are source annotations or quantities, not monetary input maps.
        closing["lots"][0]["evidence"]["amount_unit"] = "USD million"
        closing["lots"][0]["post_close"][0]["amount_unit"] = "items"
        self.f["matched_purchases"][1]["evidence"]["amount_unit"] = "EUR million"
        self.assertEqual(review(self.f), baseline)

    def test_bucket_totals_are_a_closed_control_not_a_metadata_container(self):
        self.f["population_manifest"]["gl_bucket_totals"]["amount_unit"] = "USD million"
        self.assert_open("all GL bucket totals")

    def set_shared_gl_split(self):
        self.f["matched_purchases"][0]["included_in_base_grni"]=20
        self.f["matched_purchases"][1]["included_in_base_grni"]=30
        old_split=self.f["po_gl_allocations"][0]
        old_split["amount"]=30
        new_split=deepcopy(old_split)
        new_split.update(po_line_id=self.f["matched_purchases"][0]["po_line_id"],amount=20,evidence="SIM-SECONDARY-SPLIT-A")
        self.f["po_gl_allocations"].append(new_split)
        self.f["population_manifest"]["expected_po_gl_allocations"]=deepcopy(self.f["po_gl_allocations"])

    def test_valid_shared_GL_requires_conserved_split(self):
        self.set_shared_gl_split()
        r=review(self.f)
        self.assertEqual((r["scoped_gl_lines"],r["incremental_grni"],r["buyer_cash_payment"]),(1,100,26150))

    def test_one_shared_closing_gl_liability_needs_one_legal_supplier(self):
        self.set_shared_gl_split()
        a, b = self.f["matched_purchases"]
        m = self.f["population_manifest"]
        b["supplier_id"] = "SIM-VENDOR-LEGAL-874"
        next(row for row in m["expected_po_lines"] if row["id"] == b["po_line_id"])["supplier_id"] = b["supplier_id"]
        bank_a = self.f["independent_bank_remittances"][0]
        bank_a["bank_debit"] = 100
        bank_b = dict(bank_a, id="SIM-BANK-REMITTANCE-50-B", bank_debit=50,
                      payee_supplier_id=b["supplier_id"], evidence="SIM-BANK-STATEMENT-2026-02-02-L010")
        self.f["independent_bank_remittances"].append(bank_b)
        m["expected_bank_remittances"] = deepcopy(self.f["independent_bank_remittances"])
        next(row for row in b["post_close_ledger"] if row["kind"] == "PAYMENT")["support"] = bank_b["id"]
        app_b = next(row for row in m["expected_remittance_applications"] if row["po_line_id"] == b["po_line_id"])
        app_b["remittance_id"] = bank_b["id"]

        # Amounts and bank applications tie, but this one liability cannot cover two suppliers.
        blocked = review(self.f)
        self.assertEqual((blocked["status"], blocked["nwc_delta"], blocked["buyer_cash_payment"], blocked["true_up"]),
                         ("OPEN", None, None, None))
        self.assertIn("multiple legal suppliers", blocked["exception"])

        # Separate evidenced liabilities for each supplier may still reconcile in the same batch.
        gl_b = self.f["closing_gl"][0]
        gl_b["balance"] = 30
        gl_a = dict(gl_b, id="SIM-CLOSING-GRNI-502", liability_id="SIM-VENDOR-OPEN-BALANCE-502",
                    balance=20, evidence="SIM-CLOSING-GL-ROW-502")
        self.f["closing_gl"].append(gl_a)
        m["expected_gl_lines"] = [
            {key: row[key] for key in ("id", "liability_id", "bucket", "balance")} for row in self.f["closing_gl"]]
        allocation_a = next(row for row in self.f["po_gl_allocations"] if row["po_line_id"] == a["po_line_id"])
        allocation_a["gl_line_id"] = gl_a["id"]
        m["expected_po_gl_allocations"] = deepcopy(self.f["po_gl_allocations"])
        confirmed = review(self.f)
        self.assertEqual((confirmed["status"], confirmed["scoped_gl_lines"], confirmed["nwc_delta"],
                          confirmed["buyer_cash_payment"], confirmed["true_up"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 2, 50, 26150, -300))

    def test_no_prior_GL_coverage_with_explicit_zero_totals_offsets(self):
        self.f["population_manifest"]["expected_gl_lines"]=[]
        self.f["population_manifest"]["gl_bucket_totals"]["OPERATING_GRNI"]=0
        self.f["closing_gl"]=[]
        self.f["po_gl_allocations"]=[]
        self.f["population_manifest"]["expected_po_gl_allocations"]=[]
        for p in self.f["matched_purchases"]:
            p["included_in_base_grni"]=0
        r=review(self.f)
        self.assertEqual((r["incremental_inventory"],r["incremental_grni"],r["nwc_delta"],
                          r["buyer_cash_payment"],r["true_up"]),(150,150,0,26100,-350))

    def move_b_prior_grni_to_operating_ap(self):
        b = self.f["matched_purchases"][1]
        closing = self.f["closing"]["buyer_other_close"]
        closing["operating_accruals"] -= 50
        closing["trade_payable"] += 50
        b["included_in_base_grni"] = 0
        b["included_in_base_trade_ap"] = 50
        self.f["closing_gl"][0]["bucket"] = "OPERATING_AP"
        manifest = self.f["population_manifest"]
        manifest["expected_gl_lines"][0]["bucket"] = "OPERATING_AP"
        manifest["gl_bucket_totals"].update(OPERATING_AP=50, OPERATING_GRNI=0)
        return b

    @staticmethod
    def evidence_invoice_b_before_cutoff(b):
        b["invoice_booked_at"] = "2026-01-31T22:00:00+07:00"
        b["post_close_ledger"] = [p for p in b["post_close_ledger"] if p["kind"] != "INVOICE_RECLASS"]

    def test_b_invoiced_before_cutoff_existing_ap_preserves_signed_bridge(self):
        base_close = calculate(self.f["closing"])
        baseline = review(self.f)
        b = self.move_b_prior_grni_to_operating_ap()
        self.evidence_invoice_b_before_cutoff(b)
        revised_close = calculate(self.f["closing"])
        self.assertEqual(revised_close["buyer"], base_close["buyer"])
        self.assertEqual(revised_close["buyer"]["net_debt"], 4000)

        result = review(self.f)
        self.assertEqual(result["status"], "RECONCILED_IN_TRAINING_ONLY")
        self.assertEqual(result["scoped_gl_totals"]["OPERATING_AP"], 50)
        self.assertEqual(result["detail"][1]["purchase_liability"]["closing_ap"], 50)
        self.assertEqual(
            (result["incremental_ap"], result["incremental_grni"], result["nwc_delta"],
             result["buyer_cash_payment"], result["true_up"], result["historical_buyer_ebitda_unchanged"]),
            (0, 100, 50, 26150, -300, 3650),
        )
        self.assertEqual(result["verified_remittance_splits"], baseline["verified_remittance_splits"])

    def test_b_wrong_cutoff_lane_or_accepted_qoe_withholds_batch_price(self):
        b = self.move_b_prior_grni_to_operating_ap()
        with self.subTest("invoice still after cutoff"):
            # Even a balanced, independently matched manifest cannot move a late invoice to AP.
            self.assert_open("coverage exceeds the actual closing AP/GRNI balance")
            self.assertIsNone(review(self.f)["nwc_delta"])

        self.evidence_invoice_b_before_cutoff(b)
        self.assertEqual(review(self.f)["status"], "RECONCILED_IN_TRAINING_ONLY")
        with self.subTest("same supported B also accepted in historical QoE"):
            self.f["qoe_close_adjustments"] = [
                {"po_line_id": b["po_line_id"], "status": "ACCEPTED", "amount": 50},
            ]
            self.assert_open("separate historical expense bridge")
            self.assertIsNone(review(self.f)["nwc_delta"])

    def test_b_open_nrv_or_ownership_evidence_withholds_batch_amounts(self):
        for field, placeholder in (("nrv", "  OpEn "), ("ownership", "OPEN")):
            with self.subTest(field=field):
                f = deepcopy(self.f)
                lot = next(l for l in f["closing"]["lots"] if l["sku"] == "CUTOFF-02")
                lot["evidence"][field] = placeholder
                result = review(f)
                self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                  result["true_up"]), ("OPEN", None, None, None))
                self.assertRegex(result["exception"], f"CUTOFF-02.*inventory evidence OPEN: {field}")

    def test_b_supported_zero_nrv_excludes_stock_but_keeps_grni(self):
        lot = next(l for l in self.f["closing"]["lots"] if l["sku"] == "CUTOFF-02")
        lot["buyer_nrv_per_unit"] = 0
        lot["evidence"]["nrv"] = "SIM-CUTOFF-02-ZERO-NRV"
        result = review(self.f)
        self.assertEqual(result["status"], "RECONCILED_IN_TRAINING_ONLY")
        self.assertEqual(
            (result["incremental_inventory"], result["incremental_grni"], result["nwc_delta"],
             result["buyer_cash_payment"], result["true_up"]), (100, 100, 0, 26100, -350))
        b = result["detail"][1]
        self.assertEqual(b["inventory_delta"], 0)
        self.assertEqual(
            (b["purchase_liability"]["closing_grni"], b["purchase_liability"]["baseline_grni_coverage"]),
            (50, 50))
        self.assertEqual(result["verified_remittance_splits"], {"SIM-BANK-REMITTANCE-150": 150})

    def test_scope_manifest_must_not_default_to_complete(self):
        self.f["population_manifest"]["coverage_state"]="OPEN"
        self.assert_open("incomplete independent")

    def test_missing_PO_even_if_pruned_allocation_rejected(self):
        self.f["matched_purchases"].pop()
        self.f["po_gl_allocations"].pop()
        self.assert_open("PO population mismatch")

    def test_missing_GL_line_even_if_related_allocations_pruned(self):
        self.f["closing_gl"]=[]
        self.f["po_gl_allocations"]=[]
        self.assert_open("GL population mismatch")

    def test_shared_GL_source_must_be_fully_allocated(self):
        for v in [49,51]:
            with self.subTest(v=v):
                self.f["po_gl_allocations"][0]["amount"]=v
                self.assert_open("under/over allocated GL liability")

    def test_different_GL_alias_same_economic_liability_cannot_repeat(self):
        g=deepcopy(self.f["closing_gl"][0])
        g["id"]+="-ALIAS"
        self.f["closing_gl"].append(g)
        self.f["population_manifest"]["expected_gl_lines"].append(g)
        self.f["population_manifest"]["gl_bucket_totals"]["OPERATING_GRNI"]+=50
        self.assert_open("same liability appears")

    def test_duplicate_allocation_with_different_support_blocks(self):
        a=deepcopy(self.f["po_gl_allocations"][0])
        a["evidence"]+="-SECOND-DOC"
        self.f["po_gl_allocations"].append(a)
        self.assert_open("duplicate PO-to-GL allocation")

    def test_same_lot_under_second_PO_blocked_even_when_manifest_edited(self):
        self.f["matched_purchases"][1]["lot_key"]=self.f["matched_purchases"][0]["lot_key"]
        self.f["population_manifest"]["expected_po_lines"][1]["lot_key"]=self.f["matched_purchases"][0]["lot_key"]
        self.assert_open("duplicate affected stock lot")

    def test_duplicate_post_close_journal_between_POs(self):
        self.f["matched_purchases"][1]["post_close_ledger"][0]["id"]=self.f["matched_purchases"][0]["post_close_ledger"][0]["id"]
        self.assert_open("duplicate ledger posting across PO lines")

    def test_prior_AP_assertions_cannot_override_evidence(self):
        self.f["matched_purchases"][1]["included_in_base_grni"]=41
        self.assert_open("disagrees with matched GL allocation")

    def test_detailed_scope_subtotal_must_tie_to_base_bucket(self):
        self.f["closing"]["buyer_other_close"]["operating_accruals"]=49
        self.assert_open("exceed base statement balance")

    def test_scope_requires_attested_zero_nonoperating_coverage(self):
        del self.f["population_manifest"]["gl_bucket_totals"]["DEBT_LIKE"]
        self.assert_open("all GL bucket totals")

    def test_same_liability_explicitly_in_debt_like_remains_open(self):
        g=self.f["closing_gl"][0]
        e=self.f["population_manifest"]["expected_gl_lines"][0]
        g["bucket"]=e["bucket"]="DEBT_LIKE"
        self.f["population_manifest"]["gl_bucket_totals"].update(OPERATING_GRNI=0,DEBT_LIKE=50)
        for p in self.f["matched_purchases"]:
            p["included_in_base_debt_like"]=p["included_in_base_grni"]
            p["included_in_base_grni"]=0
        self.assert_open("already in debt-like")

    def test_cross_cutoff_open(self):
        self.f["closing_gl"][0]["as_of"]="2026-02-01T08:00:00+07:00"
        self.assert_open("different cutoff")

    def test_independent_gl_row_date_cannot_conflict_with_manifest_cutoff(self):
        legacy = review(self.f)
        expected = self.f["population_manifest"]["expected_gl_lines"][0]
        expected["as_of"] = "2026-01-31T16:59:59Z"
        self.assertEqual(review(self.f), legacy)
        for date, diagnostic in (
            ("2026-02-01T23:59:59+07:00", "independent GL line"),
            ("2026-01-31T16:59:58Z", "independent GL line"),
            (None, "as_of"),
        ):
            with self.subTest(as_of=date):
                expected["as_of"] = date
                self.assert_open(diagnostic)

    def test_missing_supported_GRN_withholds_price_for_batch(self):
        del self.f["matched_purchases"][0]["evidence"]["goods_receipt"]
        self.assert_open("goods_receipt")

    def test_invoiced_grni_on_one_po_withholds_entire_batch(self):
        a, b = self.f["matched_purchases"]
        receipt_at = "2026-02-01T08:30:00+07:00"
        a.update(title_passed_at=receipt_at, physical_receipt_at=receipt_at,
                 invoice_status="CONFIRMED_UNBILLED_AT_SNAPSHOT", invoice_booked_at=None, invoice_value=None)
        invoice = a["evidence"].pop("invoice")
        a["evidence"]["unbilled_confirmation"] = "SIM-PO-A-UNBILLED-AT-SNAPSHOT"
        a["snapshot"].update(ap=0, grni=100)
        a["post_close_ledger"] = [{
            "id": "SIM-GRNI-POST-CLOSE", "at": receipt_at, "kind": "RECEIPT_ACCRUAL",
            "ap_delta": 0, "grni_delta": 100, "support": a["evidence"]["goods_receipt"],
        }]
        # PO A has no matching cash payment. Keep the independently tied PO B remittance.
        m = self.f["population_manifest"]
        for row in (self.f["independent_bank_remittances"][0], m["expected_bank_remittances"][0]):
            row["bank_debit"] = 50
        m["expected_remittance_applications"] = [
            row for row in m["expected_remittance_applications"] if row["po_line_id"] == b["po_line_id"]]
        supported = review(self.f)
        self.assertEqual((supported["status"], supported["nwc_delta"], supported["buyer_cash_payment"],
                          supported["true_up"], supported["detail"][1]["nwc_delta"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 50, 26150, -300, 50))

        a.update(invoice_status="POSTED_BY_SNAPSHOT", invoice_booked_at="2026-01-31T22:00:00+07:00",
                 invoice_value=100)
        a["evidence"]["invoice"] = invoice
        del a["evidence"]["unbilled_confirmation"]
        blocked = review(self.f)
        self.assertEqual((blocked["status"], blocked["nwc_delta"], blocked["buyer_cash_payment"],
                          blocked["true_up"]), ("OPEN", None, None, None))
        self.assertIn(a["po_line_id"], blocked["exception"])
        self.assertIn("fully invoiced purchase cannot remain in GRNI", blocked["exception"])

    def test_renamed_GL_with_reused_underlying_evidence_line(self):
        g=deepcopy(self.f["closing_gl"][0])
        g["id"]+="-ALIAS"
        g["liability_id"]+="-ALIAS"
        self.f["closing_gl"].append(g)
        self.f["population_manifest"]["expected_gl_lines"].append(g)
        self.f["population_manifest"]["gl_bucket_totals"]["OPERATING_GRNI"]+=50
        self.assert_open("duplicate GL balance evidence")

    def test_nonexistent_bank_support_blocks_even_if_local_ledger_balances(self):
        self.f["matched_purchases"][1]["post_close_ledger"][1]["support"]="SIM-NOT-A-BANK-STATEMENT-LINE"
        self.assert_open("no independently matched bank remittance")

    def test_unique_local_journal_ids_cannot_exceed_shared_bank_cap(self):
        self.f["independent_bank_remittances"][0]["bank_debit"]=100
        self.f["population_manifest"]["expected_bank_remittances"][0]["bank_debit"]=100
        self.assert_open("allocations do not equal independent debit")

    def test_missing_remittance_scope_is_not_zero(self):
        del self.f["independent_bank_remittances"]
        self.assert_open("structured independent_bank_remittances list")

    def test_removing_both_bank_row_and_payments_still_fails_control(self):
        self.f["independent_bank_remittances"]=[]
        for q in self.f["matched_purchases"]:
            q["post_close_ledger"]=[x for x in q["post_close_ledger"] if x["kind"]!="PAYMENT"]
            q["snapshot"]["ap"]=q["invoice_value"]
        self.assert_open("bank remittance population mismatch")

    def test_renaming_duplicate_bank_statement_line_still_blocks(self):
        orig=self.f["independent_bank_remittances"][0]
        alias=deepcopy(orig)
        alias["id"]+="-ALIAS"
        self.f["independent_bank_remittances"].append(alias)
        self.f["population_manifest"]["expected_bank_remittances"].append(alias)
        self.assert_open("same independent bank statement line repeated")

    def test_posted_payment_must_match_bank_value_timestamp(self):
        self.f["matched_purchases"][0]["post_close_ledger"][1]["at"]="2026-02-02T09:01:00+07:00"
        self.assert_open("posting date differs")

    def test_same_amount_wrong_bank_payee_is_not_accepted(self):
        bank=self.f["independent_bank_remittances"][0]
        bank["payee_supplier_id"]="SIM-UNRELATED-LEGAL-VENDOR"
        self.assert_open("does not match independent remittance control")
        self.f["population_manifest"]["expected_bank_remittances"][0]["payee_supplier_id"]=bank["payee_supplier_id"]
        self.assert_open("payee does not match PO vendor")

    def test_swap_in_scope_GL_assignment_with_same_total_is_not_accepted(self):
        a=self.f["po_gl_allocations"][0]
        a["po_line_id"]=self.f["matched_purchases"][0]["po_line_id"]
        self.f["matched_purchases"][0]["included_in_base_grni"]=50
        self.f["matched_purchases"][1]["included_in_base_grni"]=0
        self.assert_open("PO–GL assignments")

    def test_expected_per_PO_remittance_application_must_match(self):
        manifest=self.f["population_manifest"]["expected_remittance_applications"]
        manifest[0]["amount"],manifest[1]["amount"]=manifest[1]["amount"],manifest[0]["amount"]
        self.assert_open("independent PO-level remittance allocations")

    def test_same_amount_date_unrelated_bank_source_is_not_accepted(self):
        self.f["independent_bank_remittances"][0]["evidence"]="SIM-UNRELATED-BANK-STATEMENT-LINE"
        self.assert_open("does not match independent remittance control")

    def test_allocation_is_keyed_not_positional(self):
        self.f["po_gl_allocations"].reverse()
        self.f["matched_purchases"].reverse()
        r=review(self.f)
        self.assertEqual((r["buyer_cash_payment"],r["true_up"]),(26150,-300))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture")
    group=parser.add_mutually_exclusive_group()
    group.add_argument("--test",action="store_true")
    group.add_argument("--emit-fixture",action="store_true")
    args=parser.parse_args()
    if args.test:
        suite=unittest.defaultTestLoader.loadTestsFromTestCase(Regression)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    try:
        if args.fixture:
            with open(args.fixture, encoding="utf-8") as f:
                fixture=load_fixture_json(f)
        else:
            fixture=batch_fixture()
    except (OSError, ValueError) as exc:
        print(json.dumps({"status":"OPEN","exception":str(exc),"buyer_cash_payment":None,"true_up":None}))
        return 2
    if args.emit_fixture:
        print(json.dumps(fixture,indent=2))
        return 0
    r=review(fixture)
    print(json.dumps(r,indent=2))
    return 2 if r["status"]=="OPEN" else 0

if __name__=="__main__":
    sys.exit(main())
