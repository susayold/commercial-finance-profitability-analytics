#!/usr/bin/env python3
"""Independent synthetic NovaBite AP/GRNI cutoff exercise.

All amounts are integer VND millions. Optional amount_unit declarations on
monetary records must be exactly 'VND million'. This separate fixture demonstrates a
possible classification, not the cause of the live workbook's inventory delta.
Requires the sibling novabite_inventory_close.py (also standard library).
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import json
import sys
import unittest

from novabite_inventory_close import (
    AMOUNT_UNIT, EVIDENCE_CLASS, InvalidEvidence, calculate, load_fixture_json,
    require_amount_unit, require_int, require_text, stamp, training_fixture,
)

def matched_fixture():
    return {
        "evidence_class": EVIDENCE_CLASS,
        "scenario_label": "New training exercise; no allocation of earlier workpaper evidence",
        "closing": training_fixture(),
        "assumed_historical_buyer_ebitda_vnd_m": 3650,
        "qoe_close_adjustments": [],
        "purchase": {
            "po_line_id": "SIM-PO-CUTOFF-07-LINE-01",
            "lot_key": ["CUTOFF", "L1", "WH01"],
            "warehouse_event_id": "CUTOFF-IN",
            "units": 10,
            "po_unit_cost": 10,
            "physical_receipt_at": "2026-01-31T21:00:00+07:00",
            "title_passed_at": "2026-01-31T20:30:00+07:00",
            "invoice_status": "POSTED_BY_SNAPSHOT",
            "invoice_booked_at": "2026-02-01T10:15:00+07:00",
            "invoice_value": 100,
            "paid_at_or_before_close": 0,
            "included_in_base_trade_ap": 0,
            "included_in_base_grni": 0,
            "liability_spa_bucket": "OPERATING_NWC",
            "included_in_base_debt_like": 0,
            "included_in_base_seller_fees": 0,
            "required_match": "VERIFIED_FOR_TRAINING",
            "allow_owned_goods_in_transit": True,
            "evidence": {
                "po": "SIM-PROC-PO07",
                "goods_receipt": "SIM-PROC-GRN07-PHYSICAL",
                "title": "SIM-PROC-TERM07-FOB",
                "invoice": "SIM-PROC-INVOICE07",
                "settlement_history": "SIM-PROC-SUPPLIER07-STATEMENT",
                "ledger_snapshot": "SIM-PROC-GL07-APGRNI",
                "baseline_overlap": "SIM-PROC-APP07-OPEN-SEPARATE",
                "liability_classification": "SIM-SPA-OPERATING-NWC-07",
            },
            "snapshot": {
                "as_of": "2026-02-02T19:00:00+07:00", "ap": 0, "grni": 0,
            },
            "post_close_ledger": [
                {"id": "SIM-GL07-INVOICE-RECLASS", "at": "2026-02-01T10:15:00+07:00",
                 "kind": "INVOICE_RECLASS", "ap_delta": 100, "grni_delta": -100, "support": "SIM-PROC-INVOICE07"},
                {"id": "SIM-GL07-BANK-PAYMENT", "at": "2026-02-02T09:00:00+07:00",
                 "kind": "PAYMENT", "ap_delta": -100, "grni_delta": 0, "support": "SIM-PROC-PAYMENT07"},
            ],
        },
    }

def require_confirmed_reference(record, key, context):
    reference = require_text(record, key)
    if reference.strip().casefold() == "open":
        raise InvalidEvidence(f"{context}: {key} evidence is OPEN")
    return reference

def verify_evidence(purchase):
    po_line = require_text(purchase, "po_line_id")
    if purchase.get("required_match") != "VERIFIED_FOR_TRAINING":
        raise InvalidEvidence(f"{po_line}: purchase evidence pending verification")
    evidence = purchase.get("evidence")
    if not isinstance(evidence, dict):
        raise InvalidEvidence(f"{po_line}: evidence register missing")
    for key in ("po", "goods_receipt", "title", "settlement_history", "ledger_snapshot", "baseline_overlap", "liability_classification"):
        require_confirmed_reference(evidence, key, po_line)
    if purchase.get("invoice_status") == "POSTED_BY_SNAPSHOT":
        require_confirmed_reference(evidence, "invoice", po_line)
    elif purchase.get("invoice_status") == "CONFIRMED_UNBILLED_AT_SNAPSHOT":
        require_confirmed_reference(evidence, "unbilled_confirmation", po_line)
        if purchase.get("invoice_booked_at") is not None or purchase.get("invoice_value") is not None:
            raise InvalidEvidence("unbilled status conflicts with populated invoice fields")
    else:
        raise InvalidEvidence("invoice status unknown; a missing invoice does not prove GRNI")
    if require_text(purchase, "liability_spa_bucket") != "OPERATING_NWC":
        raise InvalidEvidence("APA/SPA liability classification is not verified as operating NWC; reconcile with deal counsel before pricing")
    if require_int(purchase, "included_in_base_debt_like") or require_int(purchase, "included_in_base_seller_fees"):
        raise InvalidEvidence("the same PO is already in debt-like items or seller fees; independent reclassification required")
    return po_line

def roll_back_liability(purchase, cutoff, *, entitled, outstanding_at_cutoff, matched_po_cost):
    """Reconstruct AP and GRNI from independent later subledger and signed journal entries."""
    evidence = purchase["evidence"]
    snapshot = purchase.get("snapshot")
    if not isinstance(snapshot, dict):
        raise InvalidEvidence("dated independent AP/GRNI snapshot missing")
    require_amount_unit(snapshot, "AP/GRNI snapshot")
    snapshot_at = stamp(snapshot, "as_of")
    if snapshot_at <= cutoff:
        raise InvalidEvidence("AP/GRNI snapshot must be after the reference instant")
    posted_at = stamp(purchase, "invoice_booked_at") if purchase["invoice_status"] == "POSTED_BY_SNAPSHOT" else None
    if posted_at is not None and posted_at > snapshot_at:
        raise InvalidEvidence("posted invoice status conflicts with the later AP/GRNI snapshot")
    accrual_at = max(stamp(purchase, "physical_receipt_at"), stamp(purchase, "title_passed_at"))
    awaiting_accrual = not entitled and accrual_at > snapshot_at
    if awaiting_accrual and posted_at is not None:
        raise InvalidEvidence("posted invoice before the matched inventory accrual is outside this training scope")
    settlements = purchase.get("post_close_ledger")
    if not isinstance(settlements, list) or any(not isinstance(row, dict) for row in settlements):
        raise InvalidEvidence("post-close AP/GRNI postings missing")
    used, parsed = set(), []
    ap_sum = grni_sum = reclasses = receipts = 0
    invoice_cash = matched_po_cost
    total_deposit = require_int(purchase, "paid_at_or_before_close")
    for row in settlements:
        movement_id = require_text(row, "id")
        require_amount_unit(row, f"AP/GRNI posting {movement_id}")
        movement_key = movement_id.strip()
        if movement_key in used:
            raise InvalidEvidence(f"duplicate AP/GRNI posting: {movement_key}")
        used.add(movement_key)
        at = stamp(row, "at")
        if not cutoff < at <= snapshot_at:
            raise InvalidEvidence(f"AP/GRNI posting outside (cutoff, snapshot]: {movement_id}")
        key = require_confirmed_reference(row, "support", movement_id)
        ap = require_int(row, "ap_delta", signed=True)
        grni = require_int(row, "grni_delta", signed=True)
        kind = require_text(row, "kind")
        if kind == "INVOICE_RECLASS":
            reclasses += 1
            if posted_at is None or at != posted_at or key != evidence["invoice"] or not (ap == -grni == invoice_cash - total_deposit):
                raise InvalidEvidence("invoice reclassification must match the invoice, timestamp and net balance once")
        elif kind == "PAYMENT":
            if not (posted_at is not None and ap < 0 and grni == 0 and at >= posted_at):
                raise InvalidEvidence("supplier payment reduces AP only, after invoice booking")
        elif kind == "RECEIPT_ACCRUAL":
            receipts += 1
            if not (not entitled and ap == 0 and grni == invoice_cash - total_deposit and
                    key == evidence["goods_receipt"] and at == accrual_at):
                raise InvalidEvidence("receipt accrual needs matched post-close receipt and title evidence")
        else:
            raise InvalidEvidence(f"unsupported AP/GRNI movement type: {kind}")
        ap_sum += ap
        grni_sum += grni
        parsed.append((at, kind, ap, grni))
    if reclasses != (1 if posted_at is not None and posted_at > cutoff else 0):
        raise InvalidEvidence("one invoice must not be missing or counted in both AP and GRNI")
    if receipts != (0 if entitled or awaiting_accrual else 1):
        raise InvalidEvidence("missing or duplicate post-close receipt accrual")

    snap_ap = require_int(snapshot, "ap")
    snap_grni = require_int(snapshot, "grni")
    ap_at_close = snap_ap - ap_sum
    grni_at_close = snap_grni - grni_sum
    expected_ap = outstanding_at_cutoff if posted_at is not None and posted_at <= cutoff else 0
    expected_grni = outstanding_at_cutoff - expected_ap
    if (ap_at_close, grni_at_close) != (expected_ap, expected_grni):
        raise InvalidEvidence("independent AP/GRNI rollback does not match the same PO entitlement and invoice status")
    # This scoped invoice covers the full PO line; none of it is still unbilled.
    if posted_at is not None and snap_grni:
        raise InvalidEvidence("fully invoiced purchase cannot remain in GRNI at the later snapshot")
    ap_run, grni_run = ap_at_close, grni_at_close
    order = {"RECEIPT_ACCRUAL": 0, "INVOICE_RECLASS": 1, "PAYMENT": 2}
    for _, kind, ap, grni in sorted(parsed, key=lambda r: (r[0], order[r[1]])):
        ap_run += ap
        grni_run += grni
        if ap_run < 0 or grni_run < 0:
            raise InvalidEvidence("AP/GRNI chronology would create a negative balance")
    if (ap_run, grni_run) != (snap_ap, snap_grni):
        raise InvalidEvidence("AP/GRNI roll-forward does not match observed balances")
    coverage_ap = require_int(purchase, "included_in_base_trade_ap")
    coverage_grni = require_int(purchase, "included_in_base_grni")
    if coverage_ap > ap_at_close or coverage_grni > grni_at_close:
        raise InvalidEvidence("claimed previous coverage exceeds the actual closing AP/GRNI balance")
    return {
        "observed_ap": snap_ap, "observed_grni": snap_grni, "post_close_ap_delta": ap_sum,
        "post_close_grni_delta": grni_sum, "closing_ap": ap_at_close, "closing_grni": grni_at_close,
        "baseline_ap_coverage": coverage_ap, "baseline_grni_coverage": coverage_grni,
        "incremental_ap": ap_at_close - coverage_ap, "incremental_grni": grni_at_close - coverage_grni,
    }

def _calculate_match(request):
    if not isinstance(request, dict):
        raise InvalidEvidence("expected a synthetic purchase record")
    if request.get("evidence_class") != EVIDENCE_CLASS:
        raise InvalidEvidence("synthetic purchase only")
    require_amount_unit(request, "matched purchase request")
    closing = request.get("closing")
    if not isinstance(closing, dict):
        raise InvalidEvidence("base closing fixture missing")
    lots = closing.get("lots")
    if not isinstance(lots,list) or any(not isinstance(lot,dict) or not isinstance(lot.get("post_close"),list) or any(
        not isinstance(ev,dict) for ev in lot["post_close"]) for lot in lots):
        raise InvalidEvidence("closing fixture lots and stock postings require structured records")
    if any(not isinstance(closing.get(k),dict) for k in ("buyer_other_close","seller_other_close")):
        raise InvalidEvidence("base buyer and seller closing balances require structured records")
    base = calculate(closing)
    p = request.get("purchase")
    if not isinstance(p,dict):
        raise InvalidEvidence("matched purchase line missing")
    require_amount_unit(p, "matched purchase line")
    po_line = verify_evidence(p)
    approved_qoe = require_int(request, "assumed_historical_buyer_ebitda_vnd_m")
    qoe_proposals = request.get("qoe_close_adjustments")
    if not isinstance(qoe_proposals, list) or any(not isinstance(item,dict) for item in qoe_proposals):
        raise InvalidEvidence("separate QoE workstream is not identified")
    for proposal in qoe_proposals:
        proposed_po = proposal.get("po_line_id")
        if not isinstance(proposed_po, str) or proposed_po.strip() != po_line.strip():
            continue
        # Identify a possible match without silently repairing the supporting join.
        if proposed_po != po_line or proposed_po != proposed_po.strip():
            raise InvalidEvidence("same-PO QoE evidence requires the exact PO line ID without outer whitespace")
        status = proposal.get("status")
        if status not in ("ACCEPTED", "OPEN", "EXCLUDED"):
            raise InvalidEvidence("same-PO QoE evidence requires an explicit ACCEPTED, OPEN or EXCLUDED decision")
        if status == "ACCEPTED":
            raise InvalidEvidence("this same closing inventory/payable issue cannot be an accepted QoE adjustment without a separate historical expense bridge")

    cutoff = stamp(closing,"cutoff")
    title = stamp(p,"title_passed_at")
    receipt = stamp(p,"physical_receipt_at")
    entitled = title <= cutoff
    if entitled and receipt > cutoff:
        if p.get("allow_owned_goods_in_transit") is not True:
            raise InvalidEvidence("owned-in-transit stock requires explicit policy and shipping/title evidence")
        require_confirmed_reference(p["evidence"], "owned_in_transit", po_line)
    units = require_int(p,"units")
    unit_cost = require_int(p,"po_unit_cost")
    gross = units * unit_cost
    if units == 0 or gross == 0:
        raise InvalidEvidence("required PO quantity and cost must be positive")
    if p["invoice_status"] == "POSTED_BY_SNAPSHOT" and require_int(p,"invoice_value") != gross:
        raise InvalidEvidence("subject purchase units × PO value must match the supplier invoice for this training scope")
    paid = require_int(p,"paid_at_or_before_close")
    if paid:
        # Do not invent the other side of a vendor deposit or reconcile it into NWC implicitly.
        raise InvalidEvidence("pre-close payment/deposit needs a separate matched cash and prepayment workpaper")
    outstanding = gross if entitled else 0
    liability = roll_back_liability(p,cutoff,entitled=entitled,outstanding_at_cutoff=outstanding,matched_po_cost=gross)
    if liability["baseline_ap_coverage"] > closing["buyer_other_close"]["trade_payable"] or \
       liability["baseline_grni_coverage"] > closing["buyer_other_close"]["operating_accruals"]:
        raise InvalidEvidence("claimed existing coverage is not in the corresponding operating liability bucket")

    amended = deepcopy(closing)
    lot_key = p.get("lot_key")
    matches = [r for r in amended["lots"] if [r[k] for k in ("sku","lot","location")] == lot_key]
    if len(matches) != 1:
        raise InvalidEvidence("purchase must match exactly one disjoint stock lot and location")
    lot = matches[0]
    # Title can pass before delivery, but this lot/location count is physical.
    if receipt > stamp(lot, "count_at"):
        raise InvalidEvidence("physical receipt is after the matched lot/location count")
    event_id = require_text(p,"warehouse_event_id")
    stock_event = [e for e in lot["post_close"] if e["id"] == event_id]
    raw_row = next(r for r in base["lots"] if r["key"] == lot_key)
    if (len(stock_event) != 1 or stock_event[0]["units_delta"] != units or
        raw_row["owned_units_at_cutoff"] != 0 or lot["buyer_unit_cost"] != unit_cost):
        raise InvalidEvidence("warehouse event, quantity, original ownership and PO cost do not match the correction scope")
    if entitled:
        # Preserve physical count; remove only the matched warehouse posting from economic
        # post-close additions (documented pre-close receipt or pre-close title in transit).
        lot["post_close"] = [row for row in lot["post_close"] if row["id"] != event_id]
    amended["buyer_other_close"]["trade_payable"] += liability["incremental_ap"]
    amended["buyer_other_close"]["operating_accruals"] += liability["incremental_grni"]
    corrected = calculate(amended)
    stock_delta = corrected["buyer"]["inventory"] - base["buyer"]["inventory"]
    payment_delta = corrected["buyer"]["cash_payment"] - base["buyer"]["cash_payment"]
    nwc_delta = stock_delta - liability["incremental_ap"] - liability["incremental_grni"]
    if payment_delta != nwc_delta or corrected["buyer"]["nwc"] - base["buyer"]["nwc"] != nwc_delta:
        raise InvalidEvidence("matched inventory and payable changes do not reconcile once through operating NWC")
    return {
        "evidence_class": EVIDENCE_CLASS, "status": "RECONCILED_IN_TRAINING_ONLY",
        "measurement_date": closing["cutoff"], "po_line_id": po_line,
        "basis": "integer VND millions; stand-alone purchase cutoff sensitivity",
        "inventory_reason": "PRE_CLOSE_RECEIPT" if entitled and receipt <= cutoff
                            else "OWNED_IN_TRANSIT" if entitled else "POST_CLOSE_TITLE",
        "inventory_delta": stock_delta, "purchase_liability": liability, "nwc_delta": nwc_delta,
        "buyer_payment_delta": payment_delta, "seller_cash_payment": corrected["seller"]["cash_payment"],
        "buyer_cash_payment": corrected["buyer"]["cash_payment"], "true_up": corrected["true_up"],
        "baseline_buyer_cash_payment": base["buyer"]["cash_payment"], "baseline_true_up": base["true_up"],
        "historical_buyer_ebitda_unchanged": approved_qoe,
        "explanation": "Modeled evidence checks are not approval of the original workbook or a real purchase claim.",
    }

def review_match(request):
    try:
        return _calculate_match(request)
    except (InvalidEvidence, KeyError, TypeError, ValueError) as exc:
        return {
            "evidence_class": EVIDENCE_CLASS, "status": "OPEN", "exception": str(exc),
            "inventory_delta": None, "nwc_delta": None, "buyer_cash_payment": None, "true_up": None,
        }

class Regression(unittest.TestCase):
    def setUp(self):
        self.f = matched_fixture()

    def test_declared_amount_units_must_match_normalized_purchase(self):
        legacy = review_match(self.f)
        p = self.f["purchase"]
        controls = [self.f, self.f["closing"]["buyer_other_close"], p, p["snapshot"], *p["post_close_ledger"]]
        for control in controls:
            control["amount_unit"] = AMOUNT_UNIT
        self.assertEqual(review_match(self.f), legacy)
        for control in controls:
            for wrong in ("VND thousand", "", None):
                with self.subTest(control=control.get("id", list(control)[:2]), amount_unit=wrong):
                    control["amount_unit"] = wrong
                    r = review_match(self.f)
                    self.assertEqual((r["status"], r["buyer_cash_payment"], r["true_up"]), ("OPEN", None, None))
                    self.assertIn("amount_unit", r["exception"])
            control["amount_unit"] = AMOUNT_UNIT

    def test_matched_inventory_and_independent_grni_rollback(self):
        r = review_match(self.f)
        self.assertEqual(r["status"],"RECONCILED_IN_TRAINING_ONLY")
        self.assertEqual((r["inventory_delta"],r["purchase_liability"]["closing_grni"],
                         r["purchase_liability"]["closing_ap"],r["nwc_delta"],
                         r["buyer_payment_delta"],r["buyer_cash_payment"],r["true_up"]),(100,100,0,0,0,26100,-350))
        self.assertEqual(r["historical_buyer_ebitda_unchanged"],3650)

    def test_settlement_history_open_is_not_supported_zero(self):
        baseline = review_match(self.f)
        self.assertEqual((baseline["status"], baseline["nwc_delta"], baseline["buyer_cash_payment"],
                          baseline["true_up"]), ("RECONCILED_IN_TRAINING_ONLY", 0, 26100, -350))
        evidence = self.f["purchase"]["evidence"]
        for marker in ("OPEN", "  oPeN "):
            with self.subTest(marker=marker):
                evidence["settlement_history"] = marker
                result = review_match(self.f)
                self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                  result["true_up"]), ("OPEN", None, None, None))
                self.assertIn("settlement_history evidence is OPEN", result["exception"])
        evidence["settlement_history"] = "OPEN-001"
        self.assertEqual(review_match(self.f), baseline)

    def test_required_purchase_and_posting_references_cannot_be_open(self):
        baseline = review_match(self.f)
        for field in ("po", "goods_receipt", "title", "ledger_snapshot", "baseline_overlap",
                      "liability_classification", "invoice", "payment_support"):
            with self.subTest(field=field):
                f = deepcopy(self.f)
                purchase = f["purchase"]
                if field == "payment_support":
                    purchase["post_close_ledger"][-1]["support"] = "  oPeN "
                    label = "support"
                else:
                    purchase["evidence"][field] = "  oPeN "
                    label = field
                result = review_match(f)
                self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                  result["true_up"]), ("OPEN", None, None, None))
                self.assertIn(f"{label} evidence is OPEN", result["exception"])
        self.f["purchase"]["evidence"]["title"] = "SIM-OPEN-TERM07"
        self.assertEqual(review_match(self.f), baseline)

    def test_missing_matching_documents_never_autoselect_inventory_only(self):
        for evidence in ("po","goods_receipt","title","baseline_overlap","ledger_snapshot"):
            with self.subTest(evidence=evidence):
                f=deepcopy(self.f)
                del f["purchase"]["evidence"][evidence]
                r=review_match(f)
                self.assertEqual(r["status"],"OPEN")
                self.assertIsNone(r["buyer_cash_payment"])

    def test_confirmed_unbilled_at_snapshot_is_supported_GRNI(self):
        p=self.f["purchase"]
        p["invoice_status"]="CONFIRMED_UNBILLED_AT_SNAPSHOT"
        p["invoice_booked_at"]=p["invoice_value"]=None
        del p["evidence"]["invoice"]
        p["evidence"]["unbilled_confirmation"]="SIM-VENDOR-UNBILLED-REGISTER"
        p["post_close_ledger"]=[]
        p["snapshot"]["grni"]=100
        r=review_match(self.f)
        self.assertEqual((r["purchase_liability"]["closing_grni"],r["purchase_liability"]["closing_ap"],
                          r["buyer_cash_payment"],r["true_up"]),(100,0,26100,-350))
        p["evidence"]["unbilled_confirmation"] = " OPEN "
        result=review_match(self.f)
        self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                          result["true_up"]), ("OPEN", None, None, None))
        self.assertIn("unbilled_confirmation evidence is OPEN", result["exception"])
        del p["evidence"]["unbilled_confirmation"]
        r=review_match(self.f)
        self.assertEqual(r["status"],"OPEN")
        self.assertIsNone(r["buyer_cash_payment"])

    def test_invoice_status_absent_is_not_unbilled(self):
        del self.f["purchase"]["invoice_status"]
        r=review_match(self.f)
        self.assertEqual((r["status"],r["true_up"]),("OPEN",None))

    def test_spa_nonoperating_bucket_blocks_before_pricing(self):
        for bucket in ("DEBT_LIKE","SELLER_FEES","NON_OPERATING","OPEN",None):
            with self.subTest(bucket=bucket):
                f = deepcopy(self.f)
                f["purchase"]["liability_spa_bucket"] = bucket
                r = review_match(f)
                self.assertEqual((r["status"],r["buyer_cash_payment"],r["true_up"]),("OPEN",None,None))

    def test_same_purchase_in_existing_debt_like_or_fees_blocks(self):
        for field, close_bucket in [
            ("included_in_base_debt_like","debt_like_capex"),
            ("included_in_base_seller_fees","seller_fees"),
        ]:
            with self.subTest(field=field):
                f = deepcopy(self.f)
                f["purchase"][field]=100
                f["closing"]["buyer_other_close"][close_bucket]+=100
                r=review_match(f)
                self.assertEqual((r["status"],r["buyer_cash_payment"],r["true_up"]),("OPEN",None,None))
                self.assertIn("already in debt-like items or seller fees",r["exception"])

    def test_classification_or_other_bucket_coverage_evidence_must_not_default(self):
        for field in ("included_in_base_debt_like","included_in_base_seller_fees"):
            with self.subTest(field=field):
                f=deepcopy(self.f)
                del f["purchase"][field]
                self.assertEqual(review_match(f)["status"],"OPEN")
        del self.f["purchase"]["evidence"]["liability_classification"]
        self.assertEqual(review_match(self.f)["status"],"OPEN")

    def test_already_accrued_in_base_not_counted_again(self):
        self.f["purchase"]["included_in_base_grni"]=100
        r = review_match(self.f)
        self.assertEqual((r["purchase_liability"]["incremental_grni"],r["nwc_delta"],
                          r["buyer_cash_payment"],r["true_up"]),(0,100,26200,-250))

    def test_wrong_lane_existing_ap_claim_rejected(self):
        self.f["purchase"]["included_in_base_trade_ap"]=100
        r=review_match(self.f)
        self.assertEqual(r["status"],"OPEN")
        self.assertIn("coverage",r["exception"])

    def test_invoice_before_cutoff_is_ap_not_grni(self):
        p=self.f["purchase"]
        p["invoice_booked_at"]="2026-01-31T22:10:00+07:00"
        p["post_close_ledger"] = p["post_close_ledger"][1:]
        r=review_match(self.f)
        self.assertEqual((r["purchase_liability"]["closing_ap"],r["purchase_liability"]["closing_grni"],
                          r["buyer_cash_payment"]),(100,0,26100))

    def test_padded_payment_posting_id_cannot_duplicate_partial_settlement(self):
        p = self.f["purchase"]
        payment = p["post_close_ledger"][-1]
        payment["ap_delta"] = -50
        p["snapshot"]["ap"] = 50
        partial = review_match(self.f)
        self.assertEqual((partial["status"], partial["purchase_liability"]["observed_ap"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 50))

        p["snapshot"]["ap"] = 0
        copied = deepcopy(payment)
        copied["id"] = " " + payment["id"] + "\t"
        p["post_close_ledger"].append(copied)
        result = review_match(self.f)
        self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                          result["true_up"]), ("OPEN", None, None, None))
        self.assertIn("duplicate AP/GRNI posting", result["exception"])

        copied.update(id=payment["id"] + "-SECOND", support="SIM-PROC-PAYMENT07-SECOND",
                      at="2026-02-02T10:00:00+07:00")
        supported = review_match(self.f)
        self.assertEqual((supported["status"], supported["purchase_liability"]["observed_ap"],
                          supported["nwc_delta"], supported["buyer_cash_payment"],
                          supported["true_up"]), ("RECONCILED_IN_TRAINING_ONLY", 0, 0, 26100, -350))

    def test_reclass_and_ap_balance_cannot_both_duplicate_grni(self):
        p=self.f["purchase"]
        p["post_close_ledger"].append(deepcopy(p["post_close_ledger"][0]))
        r=review_match(self.f)
        self.assertEqual(r["status"],"OPEN")
        self.assertIn("duplicate AP/GRNI",r["exception"])

    def test_unmatched_supplier_snapshot_opens_the_bridge(self):
        self.f["purchase"]["snapshot"]["grni"]=1
        r=review_match(self.f)
        self.assertEqual(r["status"],"OPEN")
        self.assertIn("rollback",r["exception"])

    def test_ownership_in_transit_needs_actual_agreed_policy(self):
        p=self.f["purchase"]
        p["physical_receipt_at"] = "2026-02-01T08:30:00+07:00"
        self.assertEqual(review_match(self.f)["status"],"OPEN")
        for raw in (0, 1, False, True, "   ", " oPeN ", ["SIM-BOL2026-0131"]):
            with self.subTest(non_reference=raw):
                p["evidence"]["owned_in_transit"] = raw
                result = review_match(self.f)
                self.assertEqual((result["status"], result["nwc_delta"], result["buyer_cash_payment"],
                                  result["true_up"]), ("OPEN", None, None, None))
                self.assertIn("owned_in_transit", result["exception"])
        p["evidence"]["owned_in_transit"]="SIM-BOL2026-0131"
        r=review_match(self.f)
        self.assertEqual((r["inventory_reason"],r["inventory_delta"],r["buyer_cash_payment"]),
                         ("OWNED_IN_TRANSIT",100,26100))

    def test_title_passes_after_close_neither_inventory_nor_liability(self):
        p=self.f["purchase"]
        p["title_passed_at"] = "2026-02-01T08:30:00+07:00"
        p["physical_receipt_at"] = "2026-02-01T08:30:00+07:00"
        p["post_close_ledger"].insert(0, {
            "id":"SIM-GRNI-POST-CLOSE", "at":p["physical_receipt_at"], "kind":"RECEIPT_ACCRUAL",
            "ap_delta":0, "grni_delta":100, "support":p["evidence"]["goods_receipt"],
        })
        r=review_match(self.f)
        self.assertEqual((r["inventory_reason"],r["inventory_delta"],r["purchase_liability"]["closing_grni"],
                          r["buyer_cash_payment"]),("POST_CLOSE_TITLE",0,0,26100))

    def test_unbilled_late_entitlement_respects_the_ap_snapshot_window(self):
        p = self.f["purchase"]
        p.update(physical_receipt_at="2026-02-01T08:30:00+07:00", title_passed_at="2026-02-02T12:00:01Z",
                 invoice_status="CONFIRMED_UNBILLED_AT_SNAPSHOT", invoice_booked_at=None, invoice_value=None,
                 post_close_ledger=[])
        del p["evidence"]["invoice"]
        p["evidence"]["unbilled_confirmation"] = "SIM-PO07-UNBILLED-THROUGH-SNAPSHOT"

        def assert_reconciled(observed_grni):
            r = review_match(self.f)
            self.assertEqual((r["status"], r["inventory_reason"], r["inventory_delta"], r["nwc_delta"],
                              r["seller_cash_payment"], r["buyer_cash_payment"], r["true_up"]),
                             ("RECONCILED_IN_TRAINING_ONLY", "POST_CLOSE_TITLE", 0, 0, 26450, 26100, -350))
            sub = r["purchase_liability"]
            self.assertEqual((sub["closing_ap"], sub["closing_grni"], sub["observed_ap"], sub["observed_grni"]),
                             (0, 0, 0, observed_grni))

        assert_reconciled(0)

        # 12:00Z is the inclusive 19:00+07 observation, so its accrual is required.
        p["title_passed_at"] = "2026-02-02T12:00:00Z"
        missing = review_match(self.f)
        self.assertEqual((missing["status"], missing["buyer_cash_payment"], missing["true_up"]),
                         ("OPEN", None, None))
        self.assertIn("missing or duplicate post-close receipt accrual", missing["exception"])
        p["snapshot"]["grni"] = 100
        p["post_close_ledger"] = [{
            "id": "SIM-PO07-ACCRUAL", "at": p["snapshot"]["as_of"], "kind": "RECEIPT_ACCRUAL",
            "ap_delta": 0, "grni_delta": 100, "support": p["evidence"]["goods_receipt"],
        }]
        assert_reconciled(100)

        p["title_passed_at"] = "2026-02-02T12:00:01Z"
        backdated = review_match(self.f)
        self.assertEqual((backdated["status"], backdated["nwc_delta"], backdated["buyer_cash_payment"],
                          backdated["true_up"]), ("OPEN", None, None, None))
        self.assertIn("receipt accrual needs matched post-close receipt and title evidence", backdated["exception"])

    def test_fully_invoiced_late_receipt_cannot_remain_in_grni(self):
        p = self.f["purchase"]
        p["title_passed_at"] = p["physical_receipt_at"] = "2026-02-01T08:30:00+07:00"
        p["snapshot"].update(ap=0, grni=100)
        receipt = {
            "id": "SIM-GRNI-POST-CLOSE", "at": p["physical_receipt_at"], "kind": "RECEIPT_ACCRUAL",
            "ap_delta": 0, "grni_delta": 100, "support": p["evidence"]["goods_receipt"],
        }
        for booking in ("2026-01-31T22:00:00+07:00", "2026-01-31T16:59:59Z"):
            with self.subTest(invoice_booked_at=booking):
                p.update(invoice_booked_at=booking, post_close_ledger=[receipt])
                blocked = review_match(self.f)
                self.assertEqual((blocked["status"], blocked["nwc_delta"], blocked["buyer_cash_payment"],
                                  blocked["true_up"]), ("OPEN", None, None, None))
                self.assertIn("fully invoiced purchase cannot remain in GRNI", blocked["exception"])

        p.update(invoice_status="CONFIRMED_UNBILLED_AT_SNAPSHOT", invoice_booked_at=None, invoice_value=None)
        p["evidence"]["unbilled_confirmation"] = "SIM-UNBILLED-AT-SNAPSHOT"
        genuinely_unbilled = review_match(self.f)
        self.assertEqual((genuinely_unbilled["status"], genuinely_unbilled["purchase_liability"]["observed_grni"],
                          genuinely_unbilled["buyer_cash_payment"], genuinely_unbilled["true_up"]),
                         ("RECONCILED_IN_TRAINING_ONLY", 100, 26100, -350))

    def test_lower_eligible_NRV_does_not_reduce_payable(self):
        self.f["closing"]["lots"][1]["buyer_nrv_per_unit"]=8
        r=review_match(self.f)
        self.assertEqual((r["inventory_delta"],r["purchase_liability"]["closing_grni"],r["nwc_delta"],
                          r["buyer_cash_payment"],r["true_up"]),(80,100,-20,26080,-370))
        self.assertEqual(r["historical_buyer_ebitda_unchanged"],3650)

    def test_malformed_records_return_OPEN(self):
        for case, change in [
            ("bad QoE", lambda f: f.update(qoe_close_adjustments=["bad"])),
            ("bad AP movements", lambda f: f["purchase"]["post_close_ledger"].append("bad")),
            ("bad lot", lambda f: f["closing"]["lots"].append("bad")),
            ("bad inventory movements", lambda f: f["closing"]["lots"][1]["post_close"].append("bad")),
        ]:
            with self.subTest(case=case):
                f=deepcopy(self.f)
                change(f)
                r=review_match(f)
                self.assertEqual((r["status"],r["buyer_cash_payment"]),("OPEN",None))

    def test_malformed_same_po_qoe_evidence_cannot_restore_price(self):
        po = self.f["purchase"]["po_line_id"]
        for identity, status, reason in (
            (" " + po + " ", "ACCEPTED", "exact PO line ID"),
            (po, " ACCEPTED ", "explicit ACCEPTED, OPEN or EXCLUDED"),
            (po, "accepted", "explicit ACCEPTED, OPEN or EXCLUDED"),
            (po, None, "explicit ACCEPTED, OPEN or EXCLUDED"),
        ):
            with self.subTest(identity=identity, status=status):
                self.f["qoe_close_adjustments"] = [{"po_line_id":identity, "status":status}]
                r = review_match(self.f)
                self.assertEqual((r["status"],r["buyer_cash_payment"],r["true_up"]),("OPEN",None,None))
                self.assertIn(reason,r["exception"])
        for identity, status in ((po,"OPEN"),(po,"EXCLUDED"),("SIM-SEPARATE-HISTORICAL-PO","ACCEPTED")):
            with self.subTest(identity=identity, status=status):
                self.f["qoe_close_adjustments"] = [{"po_line_id":identity, "status":status}]
                r = review_match(self.f)
                self.assertEqual((r["status"],r["buyer_cash_payment"],r["true_up"],
                                  r["historical_buyer_ebitda_unchanged"]),
                                 ("RECONCILED_IN_TRAINING_ONLY",26100,-350,3650))

    def test_no_automatic_qoe_double_count(self):
        self.f["qoe_close_adjustments"].append({
            "po_line_id":self.f["purchase"]["po_line_id"], "status":"ACCEPTED", "amount":100})
        r=review_match(self.f)
        self.assertEqual(r["status"],"OPEN")
        self.assertIn("historical expense bridge",r["exception"])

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
    if args.fixture:
        try:
            with open(args.fixture, encoding="utf-8") as f:
                fixture=load_fixture_json(f)
        except (OSError, ValueError) as exc:
            print(json.dumps({"status":"OPEN","exception":str(exc),"buyer_cash_payment":None,"true_up":None}))
            return 2
    else:
        fixture=matched_fixture()
    if args.emit_fixture:
        print(json.dumps(fixture,indent=2))
        return 0
    result=review_match(fixture)
    print(json.dumps(result,indent=2))
    return 2 if result["status"] == "OPEN" else 0

if __name__=="__main__":
    sys.exit(main())
