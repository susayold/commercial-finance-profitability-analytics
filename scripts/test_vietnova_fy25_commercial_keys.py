#!/usr/bin/env python3
"""Regressions for the frozen FY2025 synthetic commercial inputs.

From the repository root: python3 -B scripts/test_vietnova_fy25_commercial_keys.py -v
"""
import json
import subprocess
import sys
import unittest
from decimal import Decimal
from pathlib import Path

import check_vietnova_fy25_commercial_keys as grain


FIXTURES = Path(__file__).resolve().parents[1] / "data" / "finance_model" / "final_v1"
MONEY = ("actual_vnd", "budget_vnd", "variance_vnd")


class CommercialKeyAuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sales = grain.load(FIXTURES / "fact_sales.csv", grain.SALES)
        cls.budget = grain.load(FIXTURES / "fact_budget.csv", grain.BUDGET)
        cls.baseline = grain.audit(cls.sales, cls.budget)

    def assert_review_without_aggregation(self, report):
        self.assertEqual(report["status"], "REVIEW")
        self.assertNotIn("monthly", report)

    def test_clean_fixtures_cli_release_twelve_months(self):
        result = subprocess.run(
            [sys.executable, "-B", grain.__file__, "--data-root", str(FIXTURES)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)
        report = json.loads(result.stdout)
        self.assertEqual(report, json.loads(json.dumps(self.baseline)))
        self.assertEqual(report["status"], "PASS")
        self.assertFalse(any(report["exceptions"].values()))
        self.assertEqual(
            [report[field] for field in ("actual_lines", "actual_keys", "budget_rows", "budget_keys")],
            [720, 720, 720, 720],
        )
        monthly = report["monthly"]
        self.assertEqual([r["month"] for r in monthly], [f"2025-{m:02d}-01" for m in range(1, 13)])
        self.assertEqual(
            [sum(Decimal(r[field]) for r in monthly) for field in MONEY],
            [Decimal("80110481000"), Decimal("84601069110"), Decimal("-4490588110")],
        )
        for row in monthly:
            self.assertEqual(Decimal(row["actual_vnd"]) - Decimal(row["budget_vnd"]),
                             Decimal(row["variance_vnd"]), row["month"])

    def test_same_total_budget_rekey_detects_duplicate_and_missing(self):
        def monthly_total(rows, month):
            return sum(Decimal(row["BudgetRevenueVND"]) for row in rows if row["MonthStart"] == month)

        missing = ("2025-04-01", "SKU002", "CH01")
        duplicate = ("2025-04-01", "SKU001", "CH01")
        changed = [
            row | {"SKUKey": duplicate[1]} if tuple(row[key] for key in grain.KEY) == missing else row
            for row in self.budget
        ]
        self.assertEqual(len(changed), len(self.budget))
        self.assertEqual(monthly_total(changed, missing[0]), monthly_total(self.budget, missing[0]))
        report = grain.audit(self.sales, changed)
        self.assert_review_without_aggregation(report)
        self.assertEqual(report["exceptions"]["duplicate_budget_keys"], [duplicate])
        self.assertEqual(report["exceptions"]["actual_only_keys"], [missing])
        self.assertEqual(report["exceptions"]["budget_only_keys"], [])

    def test_valid_split_preserves_commercial_aggregation(self):
        i = next(i for i, row in enumerate(self.sales) if row["MonthStart"] == "2025-04-01")
        original = self.sales[i]
        amount = Decimal(original["NetRevenueVND"])
        new_id = f'{original["LineID"]}-TEST-SPLIT'
        self.assertNotIn(new_id, {row["LineID"] for row in self.sales})
        changed = self.sales[:i] + [
            original | {"NetRevenueVND": str(amount - 1)},
            original | {"LineID": new_id, "NetRevenueVND": "1"},
        ] + self.sales[i + 1:]
        report = grain.audit(changed, self.budget)
        self.assertEqual(report, self.baseline | {"actual_lines": self.baseline["actual_lines"] + 1})

    def test_duplicate_invoice_line_id_stops_aggregation(self):
        duplicate = next(row for row in self.sales if row["MonthStart"] == "2025-04-01")
        report = grain.audit([*self.sales, duplicate.copy()], self.budget)
        self.assert_review_without_aggregation(report)
        self.assertEqual(report["exceptions"]["duplicate_actual_line_ids"], [duplicate["LineID"]])

    def test_bilateral_month_loss_stops_aggregation(self):
        missing = "2025-07-01"
        report = grain.audit(
            [row for row in self.sales if row["MonthStart"] != missing],
            [row for row in self.budget if row["MonthStart"] != missing],
        )
        self.assert_review_without_aggregation(report)
        self.assertEqual(report["exceptions"]["missing_actual_months"], [missing])
        self.assertEqual(report["exceptions"]["missing_budget_months"], [missing])
        self.assertEqual(report["exceptions"]["actual_only_keys"], [])
        self.assertEqual(report["exceptions"]["budget_only_keys"], [])

    def test_alternate_budget_version_does_not_contaminate_approved(self):
        original = next(row for row in self.budget if row["MonthStart"] == "2025-04-01"
                        and row["ScenarioKey"] == "BUDGET" and row["ForecastVersionKey"] == "FY_BASE")
        alternate = original | {"ForecastVersionKey": "TEST_DRAFT",
                                "BudgetRevenueVND": str(Decimal(original["BudgetRevenueVND"]) + 1)}
        self.assertEqual(grain.audit(self.sales, [*self.budget, alternate]), self.baseline)


if __name__ == "__main__":
    unittest.main()
