#!/usr/bin/env python3
"""NovaBite training fixture: independently classify closing inventory and compute the cash true-up.
Units: individual items for quantity, integer VND millions for all amounts. Synthetic, not a ledger.
Separate invented allocation, not evidence for the existing workbook inventory difference.
Optional amount_unit declarations on monetary records must be exactly 'VND million'.
Inventory-only shocks hold AP fixed unless a separate documented AP adjustment is supplied.
Python 3.10+ standard library only. Try --emit-fixture, --fixture FILE, or --test.
"""
from __future__ import annotations

import argparse
import copy
import datetime as dt
import json
from io import StringIO
import re
import sys
import unittest

CUTOFF = "2026-01-31T23:59:59+07:00"
COUNT_AT = "2026-02-01T12:00:00+07:00"
PORTFOLIO_NWC_POS = ("trade_receivable", "prepayments")
PORTFOLIO_NWC_NEG = ("trade_payable", "operating_accruals")
EVIDENCE_FIELDS = ("seller_book", "count", "ownership", "cost", "nrv")
EVIDENCE_CLASS = "SYNTHETIC_FIXTURE"
AMOUNT_UNIT = "VND million"

def lot(sku, seller_units, counted_units, *, seller_reserve=0, nrv=10, unowned=0, post_close=None):
    return {
        "sku": sku, "lot": "L1", "location": "WH01",
        "seller_units": seller_units, "seller_unit_cost": 10,
        "seller_reserve": seller_reserve, "count_at": COUNT_AT, "counted_units": counted_units,
        "unowned_units_at_cutoff": unowned, "buyer_unit_cost": 10, "buyer_nrv_per_unit": nrv,
        "post_close": [] if post_close is None else post_close,
        "evidence": {k: f"SIM-{sku}-{k.upper()}" for k in EVIDENCE_FIELDS},
    }

def event(key, hhmm, units):
    return {"id": key, "at": f"2026-02-01T{hhmm}:00+07:00", "units_delta": units, "evidence": f"SIM-{key}"}

def training_fixture():
    return {
        "evidence_class": EVIDENCE_CLASS,
        "policy_id": "SIM-AGREED-CLOSING-INVENTORY-SCHEDULE", "policy_status": "APPROVED_FOR_TRAINING",
        "cutoff": CUTOFF, "seller_cutoff": CUTOFF, "buyer_cutoff": CUTOFF,
        "signed_ev": 30600, "signed_peg": 2400,
        "seller_other_close": {
            "trade_receivable": 1400, "prepayments": 200, "trade_payable": 1750, "operating_accruals": 650,
            "gross_cash": 1050, "restricted_cash": 300, "funded_debt": 4500, "debt_like_capex": 250, "seller_fees": 150,
        },
        "buyer_other_close": {
            "trade_receivable": 1420, "prepayments": 180, "trade_payable": 1770, "operating_accruals": 680,
            "gross_cash": 1100, "restricted_cash": 300, "funded_debt": 4500, "debt_like_capex": 300, "seller_fees": 200,
        },
        "lots": [
            lot("CORE", 280, 284, post_close=[event("CORE-IN", "08:00", 7), event("CORE-OUT", "10:00", -3)]),
            lot("CUTOFF", 10, 10, post_close=[event("CUTOFF-IN", "08:30", 10)]),
            lot("NRV", 25, 25, seller_reserve=20, nrv=6),
            lot("CONSIGNED", 7, 7, unowned=7),
        ],
    }

class InvalidEvidence(ValueError):
    """A closing result must not be used when required evidence is missing or inconsistent."""

def load_fixture_json(stream):
    """Reject ambiguous objects before parsing can discard a financial input."""
    def unique_members(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise InvalidEvidence(f"duplicate JSON member {key!r}; keep only one value per object")
            result[key] = value
        return result

    fixture = json.load(stream, object_pairs_hook=unique_members)
    if not isinstance(fixture, dict):
        raise InvalidEvidence("fixture must be a JSON object at the top level")
    return fixture


def require_text(record, key):
    value = record.get(key)
    if not isinstance(value, str) or not value.strip():
        raise InvalidEvidence(f"missing text/evidence: {key}")
    return value

def require_amount_unit(record, context):
    """An optional declaration describes normalized amounts, not source currency."""
    if isinstance(record, dict) and "amount_unit" in record and record["amount_unit"] != AMOUNT_UNIT:
        raise InvalidEvidence(f"{context}: amount_unit must be {AMOUNT_UNIT!r} for normalized numeric amounts")


def require_int(record, key, *, signed=False):
    value = record.get(key)
    if type(value) is not int or (not signed and value < 0):
        raise InvalidEvidence(f"missing or invalid integer: {key}")
    return value

def stamp(record, key):
    raw = require_text(record, key)
    try:
        value = dt.datetime.fromisoformat(raw)
    except ValueError as exc:
        raise InvalidEvidence(f"invalid timestamp: {key}") from exc
    if value.utcoffset() is None:
        raise InvalidEvidence(f"missing timezone: {key}")
    # fromisoformat may truncate beyond six decimal places. Never let lossy
    # parsing change cutoff ordering or make independent source times match.
    if re.search(r"[.,][0-9]{6}[0-9]*[1-9]", raw):
        raise InvalidEvidence(f"unsupported sub-microsecond timestamp precision: {key}")
    return value

def calculate_lot(row, cutoff, used_event_ids):
    if not isinstance(row, dict):
        raise InvalidEvidence("inventory lot rows must be objects")
    name = tuple(require_text(row, k) for k in ("sku", "lot", "location"))
    require_amount_unit(row, f"inventory lot {name}")
    evidence = row.get("evidence")
    if not isinstance(evidence, dict):
        raise InvalidEvidence(f"{name}: missing evidence map")
    for k in EVIDENCE_FIELDS:
        if require_text(evidence, k).strip().casefold() == "open":
            raise InvalidEvidence(f"{name}: inventory evidence OPEN: {k}")
    try:
        sq = require_int(row, "seller_units")
        sc = require_int(row, "seller_unit_cost")
        sr = require_int(row, "seller_reserve")
        counted = require_int(row, "counted_units")
        no_title = require_int(row, "unowned_units_at_cutoff")
        bc = require_int(row, "buyer_unit_cost")
        nrv = require_int(row, "buyer_nrv_per_unit")
    except InvalidEvidence as exc:
        raise InvalidEvidence(f"inventory lot {name}: {exc}") from exc
    count_at = stamp(row, "count_at")
    if count_at < cutoff:
        raise InvalidEvidence(f"{name}: count precedes cutoff; this calculator only rolls counts backward")
    steps = row.get("post_close")
    if not isinstance(steps, list):
        raise InvalidEvidence(f"{name}: provide movement list even when empty")
    movements_by_instant = {}
    for event in steps:
        if not isinstance(event, dict):
            raise InvalidEvidence(f"{name}: inventory movement rows must be objects")
        event_id = require_text(event, "id").strip()
        if event_id in used_event_ids:
            raise InvalidEvidence(f"duplicate inventory movement: {event_id}")
        used_event_ids.add(event_id)
        effective = stamp(event, "at")
        if not cutoff < effective <= count_at:
            raise InvalidEvidence(f"{event_id}: movement outside (cutoff, count]")
        if require_text(event, "evidence").strip().casefold() == "open":
            raise InvalidEvidence(f"{event_id}: inventory movement evidence OPEN")
        delta = require_int(event, "units_delta", signed=True)
        movements_by_instant[effective] = movements_by_instant.get(effective, 0) + delta
    net_after = sum(movements_by_instant.values())
    as_of_units = counted - net_after
    if as_of_units < 0 or no_title > as_of_units:
        raise InvalidEvidence(f"{name}: negative rollback stock or unowned units exceed quantity at cutoff")
    # Physical inventory cannot go negative between the cutoff and the count.
    # Equal instants are grouped because the records do not establish their order.
    remaining = as_of_units
    for effective, delta in sorted(movements_by_instant.items()):
        remaining += delta
        if remaining < 0:
            raise InvalidEvidence(f"{name}: negative physical stock after movement at {effective.isoformat()}")
    owned_units = as_of_units - no_title
    if sr > sq * sc:
        raise InvalidEvidence(f"{name}: seller reserve exceeds seller gross carrying value")

    # Once quantity and title are tested, cost and NRV apply to ownership-eligible units only.
    br = owned_units * max(0, bc - nrv)
    seller_value = sq * sc - sr
    buyer_value = owned_units * bc - br
    impacts = {
        "raw_physical_count_at_later_date": (counted - sq) * sc,
        "rollback_post_close_receipts_and_issues": (as_of_units - counted) * sc,
        "exclude_unowned_units": -no_title * sc,
        "unit_cost_on_owned_units": owned_units * (bc - sc),
        "reserve_change_on_owned_units": sr - br,
    }
    residual = buyer_value - seller_value - sum(impacts.values())
    if residual:
        raise InvalidEvidence(f"{name}: inventory classification does not conserve value")
    return {
        "key": list(name), "seller_value": seller_value, "buyer_value": buyer_value,
        "counted_units": counted, "net_post_close_units": net_after, "units_at_cutoff": as_of_units,
        "owned_units_at_cutoff": owned_units, "seller_reserve": sr, "buyer_reserve": br,
        "impact": impacts, "residual": residual, "evidence": evidence,
    }

def close_other(data, inv, ev, peg):
    for bucket in (*PORTFOLIO_NWC_POS, *PORTFOLIO_NWC_NEG,
                   "gross_cash", "restricted_cash", "funded_debt", "debt_like_capex", "seller_fees"):
        require_int(data, bucket)
    eligible_cash = data["gross_cash"] - data["restricted_cash"]
    if eligible_cash < 0:
        raise InvalidEvidence("restricted cash exceeds gross cash")
    nwc = inv + sum(data[k] for k in PORTFOLIO_NWC_POS) - sum(data[k] for k in PORTFOLIO_NWC_NEG)
    # Deliberate disjoint source inputs. Debt-like CapEx and seller fees are not operating AP or accruals.
    components = {
        "signed_ev": ev, "nwc_less_peg": nwc - peg, "eligible_cash": eligible_cash,
        "funded_debt": -data["funded_debt"], "debt_like_capex": -data["debt_like_capex"],
        "seller_fees": -data["seller_fees"],
    }
    net_debt = data["funded_debt"] + data["debt_like_capex"] - eligible_cash
    return {
        "inventory": inv, "nwc": nwc, "net_debt": net_debt,
        "cash_payment": sum(components.values()), "components": components,
    }

def calculate(fixture):
    if fixture.get("evidence_class") != EVIDENCE_CLASS:
        raise InvalidEvidence("use the calculator for explicitly synthetic fixtures only")
    require_amount_unit(fixture, "base closing")
    for key in ("seller_other_close", "buyer_other_close"):
        balances = fixture.get(key)
        if not isinstance(balances, dict):
            raise InvalidEvidence(f"{key} must be a closing balance object")
        require_amount_unit(balances, key)
    policy_id = require_text(fixture, "policy_id")
    if fixture.get("policy_status") != "APPROVED_FOR_TRAINING":
        raise InvalidEvidence("inventory policy is open; no supported settlement result")
    if policy_id.strip().casefold() == "open":
        raise InvalidEvidence("inventory policy reference is OPEN; no supported settlement result")
    cutoff = stamp(fixture, "cutoff")
    if any(stamp(fixture, key) != cutoff for key in ("seller_cutoff", "buyer_cutoff")):
        raise InvalidEvidence("seller estimate and buyer final must use the same cutoff")
    data = fixture.get("lots")
    if not isinstance(data, list) or not data:
        raise InvalidEvidence("inventory evidence is missing; explicit zero lots are not supported")
    used_events, used_lots, lots = set(), set(), []
    for row in data:
        result = calculate_lot(row, cutoff, used_events)
        key = tuple(part.strip() for part in result["key"])
        if key in used_lots:
            raise InvalidEvidence(f"duplicate inventory lot: {key}")
        used_lots.add(key)
        lots.append(result)
    ev = require_int(fixture, "signed_ev")
    peg = require_int(fixture, "signed_peg", signed=True)
    seller = close_other(fixture["seller_other_close"], sum(r["seller_value"] for r in lots), ev, peg)
    buyer = close_other(fixture["buyer_other_close"], sum(r["buyer_value"] for r in lots), ev, peg)
    by_item = {k: buyer["components"][k] - seller["components"][k] for k in seller["components"]}
    true_up = buyer["cash_payment"] - seller["cash_payment"]
    if sum(by_item.values()) != true_up:
        raise InvalidEvidence("closing price component changes do not reconcile")
    totals = {k: sum(r["impact"][k] for r in lots) for k in lots[0]["impact"]}
    return {
        "evidence_class": EVIDENCE_CLASS, "amount_unit": AMOUNT_UNIT, "cutoff": fixture["cutoff"],
        "inventory_classification": totals,
        "inventory_at_cutoff_quantity_effect": totals["raw_physical_count_at_later_date"] + totals["rollback_post_close_receipts_and_issues"],
        "inventory_change": buyer["inventory"] - seller["inventory"],
        "seller": seller, "buyer": buyer, "true_up": true_up, "true_up_components": by_item,
        "lots": lots,
    }

class Regression(unittest.TestCase):
    def setUp(self):
        self.f = training_fixture()

    def test_fixture_json_requires_top_level_object(self):
        for wrong in ("null", "[]", "[{}]", "true", "0", '"scalar"'):
            with self.subTest(json_text=wrong):
                with self.assertRaisesRegex(InvalidEvidence, "JSON object at the top level"):
                    load_fixture_json(StringIO(wrong))
        self.assertEqual(load_fixture_json(StringIO("{}")), {})
        self.assertEqual(load_fixture_json(StringIO('{"evidence": []}')), {"evidence": []})

    def test_fixture_json_rejects_duplicate_members_before_arithmetic(self):
        for values in ('1100, "gross_cash": 2100', '2100, "gross_cash": 1100',
                       '1100, "gross_cash": 1100', r'1100, "gross_\u0063ash": 1100'):
            with self.subTest(values=values):
                text = '{"buyer_other_close": {"gross_cash": ' + values + '}}'
                with self.assertRaisesRegex(InvalidEvidence, "duplicate JSON member 'gross_cash'"):
                    load_fixture_json(StringIO(text))
        valid = '{"seller": {"gross_cash": 1100}, "buyer": {"gross_cash": 0}}'
        self.assertEqual(load_fixture_json(StringIO(valid)), {"seller":{"gross_cash":1100},
                                                             "buyer":{"gross_cash":0}})

    def test_declared_amount_unit_matches_normalized_closing_and_lots(self):
        legacy = calculate(self.f)
        controls = [self.f, self.f["seller_other_close"], self.f["buyer_other_close"], *self.f["lots"]]
        for control in controls:
            control["amount_unit"] = AMOUNT_UNIT
        self.assertEqual(calculate(self.f), legacy)
        for control in controls:
            for wrong in ("VND thousand", "", None):
                with self.subTest(control=control.get("sku", list(control)[:2]), amount_unit=wrong):
                    control["amount_unit"] = wrong
                    with self.assertRaisesRegex(InvalidEvidence, "amount_unit"):
                        calculate(self.f)
            control["amount_unit"] = AMOUNT_UNIT
        self.f["buyer_other_close"]["gross_cash"] = self.f["buyer_other_close"]["restricted_cash"]
        self.assertEqual(calculate(self.f)["buyer"]["components"]["eligible_cash"], 0)

    def test_exact_release_totals(self):
        r = calculate(self.f)
        self.assertEqual((r["seller"]["inventory"],r["buyer"]["inventory"],r["buyer"]["nwc"]), (3200,2950,2100))
        self.assertEqual((r["seller"]["cash_payment"], r["buyer"]["cash_payment"], r["true_up"]), (26450,26100,-350))
        self.assertEqual(r["true_up_components"], {
            "signed_ev":0, "nwc_less_peg":-300, "eligible_cash":50,
            "funded_debt":0, "debt_like_capex":-50, "seller_fees":-50})
        self.assertEqual(r["inventory_at_cutoff_quantity_effect"], -100)
        self.assertEqual(r["inventory_classification"]["reserve_change_on_owned_units"], -80)
        self.assertEqual(r["inventory_classification"]["exclude_unowned_units"], -70)
        self.assertTrue(all(row["residual"] == 0 for row in r["lots"]))

    def test_rollback_and_100_reinstated_passes_through(self):
        self.f["lots"][1]["post_close"] = []
        r = calculate(self.f)
        self.assertEqual((r["buyer"]["inventory"],r["buyer"]["nwc"],r["buyer"]["cash_payment"],r["true_up"]),
                         (3050,2200,26200,-250))
        self.assertEqual(r["seller"]["cash_payment"],26450)

    def test_restored_stock_with_paired_AP_is_not_a_one_for_one_improvement(self):
        self.f["lots"][1]["post_close"] = []
        self.f["buyer_other_close"]["trade_payable"] += 100
        r = calculate(self.f)
        self.assertEqual((r["buyer"]["inventory"],r["buyer"]["nwc"],r["buyer"]["cash_payment"],r["true_up"]),
                         (3050,2100,26100,-350))

    def test_open_policy_must_block_amount(self):
        self.f["policy_status"] = "OPEN"
        with self.assertRaisesRegex(InvalidEvidence, "policy is open"):
            calculate(self.f)

    def test_title_not_warehouse_location_controls_eligibility(self):
        self.f["lots"][3]["location"] = "THIRD-PARTY-WH"
        self.f["lots"][3]["unowned_units_at_cutoff"] = 0
        r = calculate(self.f)
        self.assertEqual((r["lots"][3]["buyer_value"], r["buyer"]["inventory"],r["true_up"]), (70,3020,-280))

    def test_true_up_not_final_nwc_less_peg(self):
        self.f["seller_other_close"]["trade_receivable"] -= 100
        r = calculate(self.f)
        self.assertEqual(r["seller"]["components"]["nwc_less_peg"],-100)
        self.assertEqual(r["buyer"]["components"]["nwc_less_peg"],-300)
        self.assertEqual(r["true_up"],-250)

    def test_price_and_reserve_do_not_double_count_loss(self):
        self.f["lots"][2]["buyer_unit_cost"] = 9
        r = calculate(self.f)
        row = r["lots"][2]
        self.assertEqual((row["buyer_reserve"],row["impact"]["unit_cost_on_owned_units"],
                          row["impact"]["reserve_change_on_owned_units"],row["buyer_value"]), (75,-25,-55,150))
        self.assertEqual(r["true_up"],-350)

    def test_no_reserve_on_unowned_or_cutoff_stock(self):
        self.f["lots"][3]["buyer_nrv_per_unit"] = 0
        self.f["lots"][1]["buyer_nrv_per_unit"] = 0
        r = calculate(self.f)
        self.assertEqual([r["lots"][i]["buyer_reserve"] for i in (1,3)], [0,0])
        self.assertEqual(r["buyer"]["cash_payment"],26100)

    def test_missing_inputs_block_instead_of_zero(self):
        del self.f["lots"][0]["evidence"]["count"]
        with self.assertRaisesRegex(InvalidEvidence,"count"):
            calculate(self.f)

    def test_explicit_open_required_inventory_references_are_not_evidence(self):
        for field in ("nrv", "ownership"):
            for placeholder in ("OPEN", "  oPeN\t"):
                with self.subTest(field=field, placeholder=placeholder):
                    f = copy.deepcopy(self.f)
                    f["lots"][2]["evidence"][field] = placeholder
                    with self.assertRaisesRegex(InvalidEvidence, f"inventory evidence OPEN: {field}"):
                        calculate(f)

    def test_explicit_open_movement_reference_blocks_payment(self):
        movement = self.f["lots"][1]["post_close"][0]
        for placeholder in ("OPEN", "  oPeN\t"):
            with self.subTest(placeholder=placeholder):
                movement["evidence"] = placeholder
                with self.assertRaisesRegex(InvalidEvidence, "CUTOFF-IN: inventory movement evidence OPEN"):
                    calculate(self.f)
        movement["evidence"] = "SIM-OPEN-001"
        r = calculate(self.f)
        self.assertEqual((r["lots"][1]["units_at_cutoff"], r["lots"][1]["buyer_value"],
                          r["buyer"]["cash_payment"], r["true_up"]), (0, 0, 26100, -350))

    def test_duplicate_movement_cannot_reduce_inventory_twice(self):
        self.f["lots"][1]["post_close"].append(copy.deepcopy(self.f["lots"][1]["post_close"][0]))
        with self.assertRaisesRegex(InvalidEvidence,"duplicate inventory movement"):
            calculate(self.f)

    def test_padding_cannot_hide_a_duplicate_movement_across_lots(self):
        movement = copy.deepcopy(self.f["lots"][0]["post_close"][0])
        self.f["lots"][2]["post_close"].append(movement)
        movement["id"] = " \tCORE-IN "
        with self.assertRaisesRegex(InvalidEvidence, r"duplicate inventory movement: CORE-IN$"):
            calculate(self.f)

        # The event ID identifies a movement line, not the shared evidence document.
        movement["id"] = " CORE-IN-LINE-2 "
        r = calculate(self.f)
        self.assertEqual((r["lots"][2]["buyer_value"], r["buyer"]["cash_payment"], r["true_up"]),
                         (108, 26058, -392))

    def test_out_of_window_movement_rejected(self):
        self.f["lots"][1]["post_close"][0]["at"] = CUTOFF
        with self.assertRaisesRegex(InvalidEvidence,"movement outside"):
            calculate(self.f)

    def test_at_count_timestamp_is_included(self):
        self.f["lots"][1]["post_close"][0]["at"] = COUNT_AT
        self.assertEqual(calculate(self.f)["lots"][1]["units_at_cutoff"],0)

    def test_unrepresentable_timestamp_precision_cannot_move_an_event_inside_cutoff(self):
        movement = self.f["lots"][0]["post_close"][-1]
        movement["at"] = "2026-02-01T05:00:00.000000+00:00"
        r = calculate(self.f)
        self.assertEqual((r["seller"]["cash_payment"], r["buyer"]["cash_payment"], r["true_up"]),
                         (26450, 26100, -350))

        trailing_zero = "2026-02-02T02:00:00.012345000+00:00"
        try:
            dt.datetime.fromisoformat(trailing_zero)
        except ValueError:  # Preserve the runtime's existing timestamp grammar.
            with self.assertRaisesRegex(InvalidEvidence, "invalid timestamp: at"):
                stamp({"at": trailing_zero}, "at")
        else:
            self.assertEqual(stamp({"at": trailing_zero}, "at"),
                             stamp({"at": "2026-02-02T09:00:00.012345+07:00"}, "at"))

        # Still after the noon +07 count, even on parsers that truncate it.
        movement["at"] = "2026-02-01T05:00:00.000000100+00:00"
        with self.assertRaisesRegex(InvalidEvidence,
                                    "(unsupported sub-microsecond timestamp precision|invalid timestamp): at"):
            calculate(self.f)

    def test_event_order_must_support_physical_stock_between_cutoff_and_count(self):
        lot = self.f["lots"][2]
        issue = event("NRV-ISSUE", "07:30", -30)
        receipt = event("NRV-RECEIPT", "09:30", 35)
        lot["post_close"] = [receipt, issue]  # File row order is not movement order.
        with self.assertRaisesRegex(InvalidEvidence, "negative physical stock after movement"):
            calculate(self.f)

        # Receipt before issue is feasible; the same endpoint arithmetic still prices.
        issue["at"], receipt["at"] = receipt["at"], issue["at"]
        r = calculate(self.f)
        self.assertEqual((r["lots"][2]["units_at_cutoff"], r["lots"][2]["buyer_value"],
                          r["buyer"]["cash_payment"], r["true_up"]), (20, 120, 26070, -380))

        # Equivalent timestamps are one instant even with different UTC offsets.
        issue["at"] = "2026-02-01T00:30:00Z"
        self.assertEqual(calculate(self.f)["buyer"]["cash_payment"], 26070)

    def test_internal_transfer_uses_each_locations_count_window(self):
        source = self.f["lots"][0]
        destination = copy.deepcopy(source)
        destination.update(location="WH02", seller_units=0, counted_units=40)
        destination["evidence"] = {key: value + "-WH02" for key, value in destination["evidence"].items()}
        dispatch = event("CORE-TRANSFER-01-OUT", "09:00", -40)
        receipt = event("CORE-TRANSFER-01-IN", "09:30", 40)
        dispatch["evidence"] = receipt["evidence"] = "SIM-CORE-TRANSFER-01"
        destination["post_close"] = [receipt]
        self.f["lots"].append(destination)

        def assert_close(raw_count):
            result = calculate(self.f)
            core = [row for row in result["lots"] if row["key"][:2] == ["CORE", "L1"]]
            self.assertEqual(sum(row["counted_units"] for row in core), raw_count)
            self.assertEqual([(row["key"][2], row["owned_units_at_cutoff"]) for row in core],
                             [("WH01", 280), ("WH02", 0)])
            self.assertEqual((result["seller"]["cash_payment"], result["buyer"]["cash_payment"], result["true_up"]),
                             (26450, 26100, -350))

        source["counted_units"] = 244
        source["post_close"].append(dispatch)
        assert_close(284)

        # The transfer register still has both legs. The later dispatch does not belong
        # in the origin's rollback when the origin was counted before it left.
        source["count_at"] = "2026-02-01T08:30:00+07:00"
        source["counted_units"] = 287
        source_count = stamp(source, "count_at")
        source["post_close"] = [row for row in source["post_close"] if stamp(row, "at") <= source_count]
        assert_close(327)

        receipt["at"] = "2026-02-01T05:00:01Z"  # One second after WH02's count.
        with self.assertRaisesRegex(InvalidEvidence, r"CORE-TRANSFER-01-IN: movement outside"):
            calculate(self.f)

    def test_closing_balance_sections_require_objects_without_rejecting_zero_amounts(self):
        for side in ("seller_other_close", "buyer_other_close"):
            for invalid in ([0], [], "ledger", 1, 0, True, False, None):
                with self.subTest(side=side, invalid=invalid):
                    f = copy.deepcopy(self.f)
                    f[side] = invalid
                    with self.assertRaisesRegex(InvalidEvidence, f"{side} must be a closing balance object"):
                        calculate(f)
            f = copy.deepcopy(self.f)
            del f[side]
            with self.assertRaisesRegex(InvalidEvidence, f"{side} must be a closing balance object"):
                calculate(f)
        self.f["buyer_other_close"]["restricted_cash"] = 0
        r = calculate(self.f)
        self.assertEqual((r["seller"]["cash_payment"], r["buyer"]["cash_payment"], r["true_up"]),
                         (26450, 26400, -50))

    def test_close_cutoffs_must_match(self):
        self.f["buyer_cutoff"] = COUNT_AT
        with self.assertRaisesRegex(InvalidEvidence,"same cutoff"):
            calculate(self.f)

    def test_duplicate_lot_with_no_events_rejected(self):
        self.f["lots"].append(copy.deepcopy(self.f["lots"][2]))
        with self.assertRaisesRegex(InvalidEvidence,"duplicate inventory lot"):
            calculate(self.f)

    def test_padded_full_lot_key_cannot_duplicate_a_same_cutoff_count(self):
        core = self.f["lots"][0]
        core.update(count_at=self.f["cutoff"], counted_units=280, post_close=[])
        core["evidence"]["count"] = "SIM-CORE-AT-REFERENCE-COUNT"
        r = calculate(self.f)
        self.assertEqual((r["seller"]["cash_payment"], r["buyer"]["cash_payment"], r["true_up"]),
                         (26450, 26100, -350))

        duplicate = copy.deepcopy(core)
        for field in ("sku", "lot", "location"):
            duplicate[field] = " \t" + duplicate[field] + " "
        self.f["lots"].append(duplicate)
        with self.assertRaisesRegex(InvalidEvidence, "duplicate inventory lot"):
            calculate(self.f)

        # Case and interior spaces still distinguish separately supported locations.
        duplicate["evidence"] = {k: f"SIM-OTHER-SITE-{k}" for k in EVIDENCE_FIELDS}
        for location in ("wh01", "WH 01"):
            with self.subTest(location=location):
                duplicate["location"] = location
                r = calculate(self.f)
                self.assertEqual(r["lots"][-1]["key"], [duplicate["sku"], duplicate["lot"], location])
                self.assertEqual((r["seller"]["cash_payment"], r["buyer"]["cash_payment"]), (29250, 28900))

    def test_reject_negative_stock_and_overreserve(self):
        f = copy.deepcopy(self.f)
        f["lots"][1]["post_close"][0]["units_delta"] += 1
        with self.assertRaisesRegex(InvalidEvidence,"negative rollback"):
            calculate(f)
        self.f["lots"][2]["seller_reserve"] = 251
        with self.assertRaisesRegex(InvalidEvidence,"reserve exceeds"):
            calculate(self.f)

    def test_approved_status_does_not_override_open_policy_reference(self):
        valid = calculate(self.f)
        for marker in ("OPEN", "  oPeN "):
            with self.subTest(policy_id=marker):
                self.f["policy_id"] = marker
                with self.assertRaisesRegex(InvalidEvidence, "policy reference is OPEN"):
                    calculate(self.f)
        self.f["policy_id"] = "OPEN-001"
        self.assertEqual(calculate(self.f), valid)

    def test_zero_is_valid_full_obsolescence(self):
        self.f["lots"][2]["buyer_nrv_per_unit"] = 0
        r = calculate(self.f)
        self.assertEqual((r["lots"][2]["buyer_value"], r["true_up"]), (0,-500))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", help="Read a replacement SYNTHETIC_FIXTURE JSON file")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--emit-fixture", action="store_true")
    group.add_argument("--test", action="store_true")
    args = parser.parse_args()
    if args.test:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(Regression)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    try:
        if args.fixture:
            with open(args.fixture, encoding="utf-8") as f:
                fixture = load_fixture_json(f)
        else:
            fixture = training_fixture()
        print(json.dumps(fixture if args.emit_fixture else calculate(fixture), indent=2))
    except (InvalidEvidence, KeyError, TypeError, OSError, ValueError) as exc:
        print(json.dumps({"result":"BLOCKED","error":str(exc),"cash_payment":None}),file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    sys.exit(main())
