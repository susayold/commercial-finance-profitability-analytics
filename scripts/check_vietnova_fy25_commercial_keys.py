#!/usr/bin/env python3
"""Read-only grain QA for VietNova's synthetic FY2025 commercial facts.

Select BUDGET/FY_BASE before matching. A repeated commercial key in sales
is normal if each invoice LineID is unique. Unmatched keys require review;
they are not proof of data loss, and are never filled with zero.
Requires all 12 months in each source. A SKU/channel key absent from both
files in a populated month requires a separate approved-grid check.
"""
import argparse
import csv
import json
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path


KEY = ("MonthStart", "SKUKey", "ChannelKey")
SALES = (*KEY, "LineID", "CompanyKey", "NetRevenueVND")
BUDGET = (*KEY, "ScenarioKey", "ForecastVersionKey", "BudgetRevenueVND")
SCOPE = {"year": 2025, "company": "VN", "scenario": "BUDGET",
         "budget_version": "FY_BASE", "currency": "VND", "evidence": "synthetic",
         "coverage_limit": "A SKU/channel key absent from both inputs within a populated month is not detected."}
MONTHS = {f"{SCOPE['year']}-{month:02d}-01" for month in range(1, 13)}


def load(path, required):
    with path.open(newline="", encoding="utf-8-sig") as file:
        rows = csv.DictReader(file)
        names = rows.fieldnames or []
        if len(names) != len(set(names)) or not set(required).issubset(names):
            raise ValueError(f"{path.name}: missing required header or duplicate headers")
        data = list(rows)
        if any(None in r or any(v is None for v in r.values()) for r in data):
            raise ValueError(f"{path.name}: record width differs from header")
        return data


def months_2025(rows, source):
    for n, row in enumerate(rows, 2):
        raw = row["MonthStart"]
        try:
            month = date.fromisoformat(raw)
        except ValueError as error:
            raise ValueError(f"{source}:{n}: invalid MonthStart {raw!r}") from error
        if month.day != 1 or month.isoformat() != raw:
            raise ValueError(f"{source}:{n}: MonthStart must be YYYY-MM-01")
        if month.year == SCOPE["year"]:
            yield n, row


def token(value, label):
    if not value or value != value.strip():
        raise ValueError(f"{label}: blank or padded key {value!r}")
    return value


def amount(raw, label):
    try:
        value = Decimal(raw)
    except InvalidOperation as error:
        raise ValueError(f"{label}: invalid VND amount {raw!r}") from error
    if not value.is_finite():
        raise ValueError(f"{label}: non-finite VND amount {raw!r}")
    return value


def audit(sales, budget):
    actual_rows, budget_rows = [], []
    for n, row in months_2025(sales, "fact_sales.csv"):
        tag = f"fact_sales.csv:{n}"
        if row["CompanyKey"] != SCOPE["company"]:
            raise ValueError(f"{tag}: expected CompanyKey VN")
        key = tuple(token(row[k], f"{tag} {k}") for k in KEY)
        actual_rows.append((key, token(row["LineID"], f"{tag} LineID"),
                            amount(row["NetRevenueVND"], tag)))
    for n, row in months_2025(budget, "fact_budget.csv"):
        tag = f"fact_budget.csv:{n}"
        scenario = token(row["ScenarioKey"], f"{tag} ScenarioKey")
        version = token(row["ForecastVersionKey"], f"{tag} ForecastVersionKey")
        if (scenario, version) == (SCOPE["scenario"], SCOPE["budget_version"]):
            key = tuple(token(row[k], f"{tag} {k}") for k in KEY)
            budget_rows.append((key, amount(row["BudgetRevenueVND"], tag)))
    if not actual_rows or not budget_rows:
        raise ValueError("Selected FY2025 actual or BUDGET/FY_BASE input is empty")

    actual_keys = {key for key, _, _ in actual_rows}
    line_counts = Counter(line for _, line, _ in actual_rows)
    budget_counts = Counter(key for key, _ in budget_rows)
    budget_keys = set(budget_counts)
    exceptions = {
        "missing_actual_months": sorted(MONTHS - {key[0] for key in actual_keys}),
        "missing_budget_months": sorted(MONTHS - {key[0] for key in budget_keys}),
        "duplicate_actual_line_ids": sorted(k for k, n in line_counts.items() if n > 1),
        "duplicate_budget_keys": sorted(k for k, n in budget_counts.items() if n > 1),
        "actual_only_keys": sorted(actual_keys - budget_keys),
        "budget_only_keys": sorted(budget_keys - actual_keys),
    }
    passed = not any(exceptions.values())
    report = {"scope": dict(SCOPE), "status": "PASS" if passed else "REVIEW",
              "actual_lines": len(actual_rows), "actual_keys": len(actual_keys),
              "budget_rows": len(budget_rows), "budget_keys": len(budget_keys),
              "exceptions": exceptions}
    if not passed:
        return report

    actual_by_key = defaultdict(Decimal)
    for key, _, vnd in actual_rows:
        actual_by_key[key] += vnd
    budget_by_key = dict(budget_rows)
    monthly = defaultdict(lambda: [Decimal(0), Decimal(0)])
    for key, actual in sorted(actual_by_key.items()):
        monthly[key[0]][0] += actual
        monthly[key[0]][1] += budget_by_key[key]
    report["monthly"] = [
        {"month": month, "actual_vnd": str(actual), "budget_vnd": str(plan),
         "variance_vnd": str(actual - plan)}
        for month, (actual, plan) in sorted(monthly.items())
    ]
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path,
                        default=Path("data/finance_model/final_v1"))
    args = parser.parse_args()
    try:
        report = audit(load(args.data_root / "fact_sales.csv", SALES),
                       load(args.data_root / "fact_budget.csv", BUDGET))
    except (OSError, ValueError, csv.Error) as error:
        print(json.dumps({"status": "ERROR", "scope": SCOPE, "error": str(error)}))
        return 2
    print(json.dumps(report, indent=2))
    return 0 if report["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
