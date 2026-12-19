#!/usr/bin/env python3
"""Run the FY25 source-to-control CLI against tracked and isolated synthetic inputs."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().with_name("reconcile_vietnova_fy25_ar_ap.py")
ROOT = SCRIPT.parents[1]
AR = Path("data/operating_inputs/receivables.csv")
AP = Path("data/operating_inputs/payables.csv")
TB = Path("data/accounting/trial_balance_monthly.csv")


def run_cli(period="2025-12", root=ROOT):
    proc = subprocess.run([sys.executable, str(SCRIPT), period, "--root", str(root)],
                          check=False, capture_output=True, text=True)
    return proc.returncode, json.loads(proc.stdout)


def edited(raw, mutate):
    reader = csv.DictReader(raw.decode().splitlines())
    rows = list(reader)
    mutate(rows)
    return reader.fieldnames, rows


def adjust_tb(rows, amount):
    for row in rows:
        if row["period"] == "2025-12":
            for account, field in (("1100", "debit_vnd"), ("2000", "credit_vnd")):
                if row["account"] == account:
                    row[field] = str(int(row[field]) + amount)


class SourceControls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.originals = {path: (ROOT / path).read_bytes() for path in (AR, AP, TB)}

    @classmethod
    def tearDownClass(cls):
        if any((ROOT / path).read_bytes() != original for path, original in cls.originals.items()):
            raise AssertionError("Tracked source fixture changed during test")

    def isolated(self, path, change):
        with tempfile.TemporaryDirectory() as directory:
            clone = Path(directory)
            for relative, raw in self.originals.items():
                destination = clone / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                if relative == path:
                    fields, rows = edited(raw, change)
                    with destination.open("w", encoding="utf-8", newline="") as stream:
                        writer = csv.DictWriter(stream, fieldnames=fields)
                        writer.writeheader()
                        writer.writerows(rows)
                else:
                    destination.write_bytes(raw)
            return run_cli(root=clone)

    def test_all_twelve_exact_and_december_signed_anchor(self):
        for month in range(1, 13):
            with self.subTest(month=month):
                code, report = run_cli(f"2025-{month:02}")
                self.assertEqual((code, report["status"]), (0, "PASS"))
                self.assertEqual(report["trial_balance"]["debit_minus_credit_vnd"], 0)
                ar, ap = (report["account_ties"][key] for key in ("AR", "AP"))
                self.assertEqual((ar["account"], ap["account"]), ("1100", "2000"))
                self.assertEqual((ar["source_rows"], ap["source_rows"]), (24, 4))
                self.assertEqual((ar["source_minus_tb_vnd"], ap["source_minus_tb_vnd"]), (0, 0))
        self.assertEqual(ar["source_debit_minus_credit_vnd"], 6_082_515_405)
        self.assertEqual(ap["source_debit_minus_credit_vnd"], -3_612_700_077)
        self.assertEqual(report["trial_balance"]["debit_vnd"], 11_017_210_077)

    def test_compensated_signed_movements_fail_even_if_tb_balances(self):
        for change in (1_000_000, -1_000_000):
            with self.subTest(change=change):
                code, report = self.isolated(TB, lambda rows: adjust_tb(rows, change))
                self.assertEqual((code, report["status"]), (1, "FAIL"))
                self.assertEqual(report["trial_balance"]["debit_minus_credit_vnd"], 0)
                self.assertEqual(report["account_ties"]["AR"]["source_minus_tb_vnd"], -change)
                self.assertEqual(report["account_ties"]["AP"]["source_minus_tb_vnd"], change)

    def test_integer_vnd_tolerance_boundary(self):
        for change, expected in ((1, 0), (2, 1)):
            with self.subTest(change=change):
                code, report = self.isolated(TB, lambda rows: adjust_tb(rows, change))
                self.assertEqual(code, expected)
                self.assertEqual(report["account_ties"]["AR"]["source_minus_tb_vnd"], -change)

    def test_duplicate_keys_fail(self):
        for path, period_col, period, key in (
            (AR, "month", "2025-12-01", "customer_id"),
            (AP, "month", "2025-12-01", "supplier_id"),
            (TB, "period", "2025-12", "account"),
        ):
            with self.subTest(path=path):
                code, report = self.isolated(path, lambda rows: rows.append(
                    next(row.copy() for row in rows if row[period_col] == period)))
                self.assertEqual((code, report["status"]), (1, "FAIL"))
                self.assertIn(f"duplicate {key}", report["error"])

    def test_no_same_period_source_does_not_report_balances(self):
        for code, report in (run_cli("2027-04"), run_cli("2024-12"),
                             self.isolated(AP, lambda rows: rows.__setitem__(
                                 slice(None), [row for row in rows if row["month"] != "2025-12-01"]))):
            self.assertEqual((code, report["status"]), (3, "NO_SAME_PERIOD_SOURCE"))
            self.assertNotIn("account_ties", report)
            self.assertNotIn("trial_balance", report)

    def test_missing_control_in_present_tb_fails(self):
        code, report = self.isolated(TB, lambda rows: rows.__setitem__(
            slice(None), [row for row in rows if (row["period"], row["account"]) != ("2025-12", "1100")]))
        self.assertEqual((code, report["status"]), (1, "FAIL"))
        self.assertIn("missing control account 1100", report["error"])

    def test_blank_is_not_zero_and_noninteger_is_rejected(self):
        for invalid in ("", "12.34"):
            with self.subTest(value=invalid):
                code, report = self.isolated(AR, lambda rows: next(
                    row for row in rows if row["month"] == "2025-12-01").__setitem__("closing_ar", invalid))
                self.assertEqual((code, report["status"]), (1, "FAIL"))
                self.assertIn("expected an integer VND", report["error"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
