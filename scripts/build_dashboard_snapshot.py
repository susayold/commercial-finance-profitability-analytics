"""Build the recruiter dashboard snapshot from the governed FP&A project data."""

from __future__ import annotations

import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "data" / "finance_model" / "final_v1"
LIQUIDITY_TOLERANCE_VND_MN = 0.01


def rows(path: Path):
    with path.open(newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def num(value: str | None) -> float:
    return float(value or 0)


def round2(value: float) -> float:
    return round(value, 2)


def governed_liquidity(schedule):
    """Use Jan–Dec FY2026 for both scenario lanes, never CSV row order."""
    keys = [
        (scenario, f"2026-{month:02d}-01")
        for scenario in ("BASE", "DOWNSIDE") for month in range(1, 13)
    ]
    expected = set(keys)
    by_key = {}
    for row in schedule:
        key = (row.get("scenario"), row.get("month"))
        if key not in expected or key in by_key:
            raise ValueError(f"Unexpected or duplicate FY2026 liquidity scenario/month: {key}")
        by_key[key] = row
    if missing := expected - by_key.keys():
        raise ValueError(f"Missing FY2026 liquidity scenario/month: {sorted(missing)}")

    tolerance = LIQUIDITY_TOLERANCE_VND_MN
    prior = {}
    for key in keys:
        row = by_key[key]

        def amount(field):
            try:
                value = float(row[field + "_vnd_mn"])
            except (ValueError, TypeError, KeyError) as error:
                raise ValueError(f"{key}: missing or invalid {field}") from error
            if not math.isfinite(value):
                raise ValueError(f"{key}: non-finite {field}")
            return value

        def tie(left, right, label):
            if not math.isclose(left, right, rel_tol=0, abs_tol=tolerance):
                raise ValueError(f"{key}: {label} does not reconcile")

        opening_cash, opening_debt = amount("opening_cash"), amount("opening_revolver")
        closing_cash, closing_debt = amount("ending_cash"), amount("closing_revolver")
        draw, repayment = amount("revolver_draw"), amount("revolver_repayment")
        if key[0] in prior:
            prior_cash, prior_debt = prior[key[0]]
            tie(opening_cash, prior_cash, "opening cash vs prior closing")
            tie(opening_debt, prior_debt, "opening revolver vs prior closing")
        cash_before_revolver = opening_cash + amount("operating_cash_flow") - sum(
            amount(field) for field in ("capex", "working_capital_cash_use", "interest", "principal")
        )
        cash_floor, revolver_limit = amount("min_cash_policy"), amount("revolver_limit")
        # FY2026 rehearsal only: the documented waterfall determines gross flows,
        # not merely their net effect on closing cash and revolving debt.
        remaining_capacity = revolver_limit - opening_debt
        if opening_debt < -tolerance or remaining_capacity < -tolerance:
            raise ValueError(f"{key}: opening revolver debt is outside facility bounds")
        expected_draw = min(max(0, cash_floor - cash_before_revolver), remaining_capacity)
        expected_repayment = min(opening_debt, max(0, cash_before_revolver - cash_floor))
        tie(draw, expected_draw, "revolver draw vs cash-floor policy")
        tie(repayment, expected_repayment, "revolver repayment vs cash-floor policy")
        tie(closing_cash, cash_before_revolver + draw - repayment, "cash roll-forward")
        tie(closing_debt, opening_debt + draw - repayment, "revolver roll-forward")
        tie(amount("liquidity_headroom"), closing_cash + revolver_limit - closing_debt - cash_floor, "liquidity headroom")
        prior[key[0]] = (closing_cash, closing_debt)
    return [by_key[key] for key in keys]


def check_gross_revolver_guard(schedule):
    """Ensure the active release gate rejects a balanced but unsupported gross cycle."""
    def cycle_room(row):
        opening, limit, draw, repayment = (num(row[f"{field}_vnd_mn"]) for field in (
            "opening_revolver", "revolver_limit", "revolver_draw", "revolver_repayment",
        ))
        return min(limit - opening - draw, opening - repayment)

    probe = max((row for row in schedule if row["scenario"] == "DOWNSIDE"), key=cycle_room)
    extra = min(100.0, cycle_room(probe))
    if extra <= 2 * LIQUIDITY_TOLERANCE_VND_MN:
        raise ValueError("Page 7 gross revolver regression needs a Downside month with room for both legs")
    draw, repayment = (num(probe[f"revolver_{leg}_vnd_mn"]) + extra for leg in ("draw", "repayment"))
    mutated = {**probe, "revolver_draw_vnd_mn": str(draw), "revolver_repayment_vnd_mn": str(repayment)}
    key = (probe["scenario"], probe["month"])
    try:
        governed_liquidity([mutated if row is probe else row for row in schedule])
    except ValueError as error:
        if str(error) != f"{key}: revolver draw vs cash-floor policy does not reconcile":
            raise ValueError("Page 7 gross revolver regression failed for an unrelated reason") from error
    else:
        raise ValueError("Page 7 gross revolver regression accepted a balanced unsupported draw/repayment")


def build_cash_bridge(schedule):
    """FY2026 Downside-minus-Base bridge, in VND million."""
    scenarios = {
        scenario: sorted(
            (row for row in schedule if row["scenario"] == scenario),
            key=lambda row: row["month"],
        )
        for scenario in ("BASE", "DOWNSIDE")
    }
    base, downside = scenarios["BASE"], scenarios["DOWNSIDE"]
    months = [f"2026-{month:02d}-01" for month in range(1, 13)]
    if any([row["month"] for row in group] != months for group in (base, downside)):
        raise ValueError("Cash bridge requires all 12 unique FY2026 months per scenario")
    if num(base[0]["opening_cash_vnd_mn"]) != num(downside[0]["opening_cash_vnd_mn"]):
        raise ValueError("Cash bridge requires matching opening cash")

    def delta(column):
        return sum(num(row[column]) for row in downside) - sum(num(row[column]) for row in base)

    start = num(base[-1]["ending_cash_vnd_mn"])
    end = num(downside[-1]["ending_cash_vnd_mn"])
    drivers = {
        "operatingCashVndM": delta("operating_cash_flow_vnd_mn"),
        "capexVndM": -delta("capex_vnd_mn"),
        "workingCapitalVndM": -delta("working_capital_cash_use_vnd_mn"),
        "interestVndM": -delta("interest_vnd_mn"),
        "termPrincipalVndM": -delta("principal_vnd_mn"),
        "netRevolverVndM": delta("revolver_draw_vnd_mn") - delta("revolver_repayment_vnd_mn"),
    }
    if abs(start + sum(drivers.values()) - end) > 0.01:
        raise ValueError("FY2026 cash bridge does not reconcile to downside ending cash")
    return {"baseEndingCashVndM": start, **drivers, "downsideEndingCashVndM": end}



liquidity_rows = governed_liquidity(rows(ROOT / "data" / "liquidity_stress_synthetic.csv"))
liquidity = [
    {
        "scenario": row["scenario"].title(),
        "month": row["month"][:7],
        "headroom": round2(num(row["liquidity_headroom_vnd_mn"])),
        "endingCash": round2(num(row["ending_cash_vnd_mn"])),
        "revolverDraw": round2(num(row["revolver_draw_vnd_mn"])),
        "minCashPolicy": round2(num(row["min_cash_policy_vnd_mn"])),
    }
    for row in liquidity_rows
]
cash_bridge = build_cash_bridge(liquidity_rows)
if sys.argv[1:] == ["--check-liquidity"]:
    published = json.loads((ROOT / "site/data/dashboard_snapshot.json").read_text(encoding="utf-8"))
    series = published.get("liquidity")
    if series != liquidity or any(
        type(point[field]) not in (int, float)
        for point in series for field in ("headroom", "endingCash", "revolverDraw", "minCashPolicy")
    ):
        raise SystemExit("Page 7 liquidity series does not match the ordered FY2026 source")
    if published.get("liquidityCashBridge") != cash_bridge:
        raise SystemExit("Page 7 closing cash bridge does not match the FY2026 source")
    # Page 10 reads this separate, published Downside capsule, not the chart series.
    downside = [row for row in liquidity_rows if row["scenario"] == "DOWNSIDE"]
    down_dec = downside[-1]
    first_negative = next((row["month"] for row in downside if num(row["liquidity_headroom_vnd_mn"]) < 0), None)
    month_names = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    expected_stress = {
        "firstNegative": (f"{month_names[int(first_negative[5:7]) - 1]}-{first_negative[:4]}" if first_negative else None),
        "decCashBn": num(down_dec["ending_cash_vnd_mn"]) / 1000,
        "decRevolverBn": num(down_dec["closing_revolver_vnd_mn"]) / 1000,
        "decHeadroomBn": num(down_dec["liquidity_headroom_vnd_mn"]) / 1000,
        "minimumCashBn": num(down_dec["min_cash_policy_vnd_mn"]) / 1000,
    }
    stress = json.loads((ROOT / "site/data/generated/page7-cash-wc.json").read_text(encoding="utf-8"))["stress"]
    for field, value in expected_stress.items():
        if field not in stress or (type(value) is float and type(stress[field]) not in (float, int)) or stress[field] != value:
            raise SystemExit(f"Page 7 Downside stress summary {field} does not match the FY2026 source")
    if expected_stress["firstNegative"] != "Oct-2026":
        raise SystemExit("Page 7's annotated October first breach no longer matches the FY2026 source")
    # The current Page 7 Base ending revolver is a fixed zero, not a December draw.
    # Do not release a changed Base balance until it has its own published field.
    base_dec = next(row for row in liquidity_rows if (row["scenario"], row["month"]) == ("BASE", "2026-12-01"))
    if num(base_dec["closing_revolver_vnd_mn"]) != 0:
        raise SystemExit("Page 7 Base closing revolver is no longer zero; publish the updated ending balance before release")
    check_gross_revolver_guard(liquidity_rows)
    print("PASS: Page 7 synthetic FY2026 scenario/month, roll-forward and published liquidity")
    raise SystemExit(0)


sales = rows(MODEL / "fact_sales.csv")
sales_2025 = [row for row in sales if row["MonthStart"].startswith("2025-")]
opex = [row for row in rows(MODEL / "fact_opex_headcount.csv") if row["Period"].startswith("2025-")]

channel_names = {row["ChannelKey"]: row["Channel"] for row in rows(MODEL / "dim_channel.csv")}

monthly = defaultdict(lambda: {"revenue": 0.0, "cogs": 0.0, "grossProfit": 0.0, "contribution": 0.0, "opex": 0.0})
for row in sales_2025:
    month = row["MonthStart"][:7]
    revenue = num(row["NetRevenueVND"])
    cogs = num(row["CorrectedCOGSVND"])
    monthly[month]["revenue"] += revenue
    monthly[month]["cogs"] += cogs
    monthly[month]["grossProfit"] += revenue - cogs
    monthly[month]["contribution"] += num(row["ContributionProfitVND"])
for row in opex:
    month = row["Period"]
    monthly[month]["opex"] += num(row["OPEXActualVND"])

monthly_rows = []
for month in sorted(monthly):
    item = monthly[month]
    item["ebitdaProxy"] = item["grossProfit"] - item["opex"]
    monthly_rows.append(
        {
            "month": month,
            "label": month[5:7],
            **{key: round2(value / 1_000_000_000) for key, value in item.items()},
        }
    )

channel = defaultdict(lambda: {"netSales": 0.0, "grossSales": 0.0, "contribution": 0.0})
for row in sales_2025:
    key = row["ChannelKey"]
    channel[key]["netSales"] += num(row["NetRevenueVND"])
    channel[key]["grossSales"] += num(row["GrossSalesVND"])
    channel[key]["contribution"] += num(row["ContributionProfitVND"])
channel_rows = []
for key, item in sorted(channel.items(), key=lambda pair: pair[1]["netSales"], reverse=True):
    channel_rows.append(
        {
            "channel": channel_names.get(key, key),
            "netSales": round2(item["netSales"] / 1_000_000_000),
            "grossSales": round2(item["grossSales"] / 1_000_000_000),
            "contribution": round2(item["contribution"] / 1_000_000_000),
            "contributionMargin": round2(item["contribution"] / item["netSales"] * 100) if item["netSales"] else 0,
        }
    )

scenario_rows = []
for row in rows(ROOT / "data" / "scenarios" / "scenario_summary.csv"):
    scenario_rows.append(
        {
            "scenario": row["scenario"].title(),
            "revenue": round2(num(row["revenue_vnd_bn"])),
            "grossProfit": round2(num(row["gross_profit_vnd_bn"])),
            "opex": round2(num(row["opex_vnd_bn"])),
            "ebitdaProxy": round2(num(row["ebitda_proxy_vnd_bn"])),
            "ebitdaMargin": round2(num(row["ebitda_proxy_margin_pct"])),
            "contribution": round2(num(row["contribution_vnd_bn"])),
            "ccc": round2(num(row["ccc_days"])),
        }
    )

customers = []
for row in rows(ROOT / "data" / "customer_profitability_synthetic.csv"):
    customers.append(
        {
            "id": row["customer_id"],
            "name": row["customer_name"],
            "channel": row["channel"],
            "netSales": round2(num(row["net_sales_vnd_mn"]) / 1000),
            "contributionMargin": round2(num(row["contribution_margin_pct"])),
            "dso": round2(num(row["dso_days"])),
            "workingCapitalCost": round2(num(row["working_capital_cost_vnd_mn"]) / 1000),
            "afterWcContribution": round2(num(row["contribution_after_wc_cost_vnd_mn"]) / 1000),
            "strategicFlag": row["strategic_flag"],
        }
    )


promotions = []
for row in rows(ROOT / "data" / "promotion_roi_synthetic.csv"):
    promotions.append(
        {
            "id": row["event"].split()[0],
            "name": row["event"][5:],
            "roi": round2(num(row["roi_on_spend"])),
            "incrementalContribution": round2(num(row["incremental_cm_after_spend_vnd"]) / 1_000_000_000),
            "decision": row["decision"].replace("_", " ").title(),
        }
    )

budget = []
for row in rows(ROOT / "data" / "budget_reallocation_synthetic.csv"):
    budget.append(
        {
            "channel": row["channel"],
            "current": round2(num(row["current_budget_vnd"]) / 1_000_000),
            "recommended": round2(num(row["recommended_budget_vnd"]) / 1_000_000),
            "delta": round2(num(row["budget_delta_vnd"]) / 1_000_000),
            "marginalRoi": round2(num(row["marginal_roi"])),
            "decision": row["decision"].replace("_", " "),
        }
    )

snapshot = {
    "period": "FY2025",
    "currency": "VND bn unless stated",
    "evidence": "SIMULATED / DERIVED — governed project case data",
    "monthly": monthly_rows,
    "channels": channel_rows,
    "scenarios": scenario_rows,
    "customers": customers,
    "liquidity": liquidity,
    "liquidityCashBridge": cash_bridge,
    "promotions": promotions,
    "budget": budget,
    "sources": [
        "data/finance_model/final_v1/fact_sales.csv",
        "data/finance_model/final_v1/fact_opex_headcount.csv",
        "data/scenarios/scenario_summary.csv",
        "data/customer_profitability_synthetic.csv",
        "data/liquidity_stress_synthetic.csv",
        "data/promotion_roi_synthetic.csv",
        "data/budget_reallocation_synthetic.csv",
    ],
}

output = ROOT / "site" / "data" / "dashboard_snapshot.json"
output.write_text(json.dumps(snapshot, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"output": str(output), "monthly": len(monthly_rows), "channels": len(channel_rows), "customers": len(customers), "liquidity_rows": len(liquidity)}))
