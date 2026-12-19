#!/usr/bin/env python3
"""Reconcile one FY25 month of VietNova's synthetic AR/AP exports to its derived TB."""
import argparse
import csv
from decimal import Decimal
import json
import re
from pathlib import Path

SOURCES = {
    "AR": ("data/operating_inputs/receivables.csv", "month", ("customer_id", "closing_ar")),
    "AP": ("data/operating_inputs/payables.csv", "month", ("supplier_id", "closing_ap")),
    "TB": ("data/accounting/trial_balance_monthly.csv", "period", ("account", "debit_vnd", "credit_vnd")),
}
TOLERANCE_VND = 1
PERIOD = re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])")
INTEGER = re.compile(r"-?[0-9]+")
FIXED_DECIMAL = re.compile(r"-?[0-9]+(?:\.[0-9]+)?")


def selected_rows(root, path, period_col, required, target):
    try:
        with (root / path).open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file, strict=True)
            names = reader.fieldnames or []
            if len(set(names)) != len(names) or not set((period_col, *required)) <= set(names):
                raise ValueError(f"{path}: missing or duplicate required header")
            rows = []
            for row in reader:
                if row[period_col] == target:
                    if None in row or any(row[column] is None for column in required):
                        raise ValueError(f"{path}:{reader.line_num}: malformed row")
                    rows.append(row)
            return rows
    except FileNotFoundError:
        return []


def by_key(rows, column, source):
    keyed = {}
    for row in rows:
        key = row[column]
        if not key or key != key.strip():
            raise ValueError(f"{source}: empty or padded {column}")
        if key in keyed:
            raise ValueError(f"{source}: duplicate {column} {key!r}")
        keyed[key] = row
    return keyed


def vnd(value, label):
    if not INTEGER.fullmatch(value):
        raise ValueError(f"{label}: expected an integer VND amount, got {value!r}")
    return int(value)


def sum_tb(accounts, column):
    # Unrelated TB lines may be signed or fractional in the authored synthetic export.
    amounts = []
    for key, row in accounts.items():
        amount = row[column]
        if not FIXED_DECIMAL.fullmatch(amount):
            raise ValueError(f"TB {key} {column}: expected a signed decimal VND amount, got {amount!r}")
        amounts.append(Decimal(amount))
    return sum(amounts, Decimal(0))


def json_vnd(amount):
    # Preserve fractional other-account totals without a float conversion.
    return int(amount) if amount == amount.to_integral_value() else format(amount, "f")


def reconcile(root, period):
    report = {"period": period, "basis": "VietNova synthetic operating exports vs derived trial balance; not ERP evidence"}
    if not period.startswith("2025-"):
        return 3, dict(report, status="NO_SAME_PERIOD_SOURCE", reason="Outside this FY25-only control")
    rows = {
        source: selected_rows(root, path, period_col, required, period if source == "TB" else period + "-01")
        for source, (path, period_col, required) in SOURCES.items()
    }
    missing = [source for source, selected in rows.items() if not selected]
    if missing:
        return 3, dict(report, status="NO_SAME_PERIOD_SOURCE", missing_sources=missing)

    customers = by_key(rows["AR"], "customer_id", "AR")
    suppliers = by_key(rows["AP"], "supplier_id", "AP")
    accounts = by_key(rows["TB"], "account", "TB")
    for account in ("1100", "2000"):
        if account not in accounts:
            raise ValueError(f"TB: missing control account {account} for {period}")

    ties = {}
    for source, ledger, column, account, sign in (
        ("AR", customers, "closing_ar", "1100", 1),
        ("AP", suppliers, "closing_ap", "2000", -1),
    ):
        closing = sum(vnd(row[column], f"{source} {key} {column}") for key, row in ledger.items())
        source_signed = sign * closing
        debit = vnd(accounts[account]["debit_vnd"], f"TB {account} debit")
        credit = vnd(accounts[account]["credit_vnd"], f"TB {account} credit")
        tb_signed = debit - credit
        variance = source_signed - tb_signed
        ties[source] = {
            "account": account, "source_rows": len(ledger), "source_closing_vnd": closing,
            "source_debit_minus_credit_vnd": source_signed, "tb_debit_minus_credit_vnd": tb_signed,
            "source_minus_tb_vnd": variance, "within_tolerance": abs(variance) <= TOLERANCE_VND,
        }
    tb_debits, tb_credits = (sum_tb(accounts, column) for column in ("debit_vnd", "credit_vnd"))
    residual = tb_debits - tb_credits
    passed = abs(residual) <= TOLERANCE_VND and all(tie["within_tolerance"] for tie in ties.values())
    return (0 if passed else 1), dict(
        report, status="PASS" if passed else "FAIL", tolerance_vnd=TOLERANCE_VND,
        account_ties=ties, trial_balance={"accounts": len(accounts), "debit_vnd": json_vnd(tb_debits),
                                        "credit_vnd": json_vnd(tb_credits),
                                        "debit_minus_credit_vnd": json_vnd(residual)},
    )


def main():
    parser = argparse.ArgumentParser(
        description=__doc__,
        epilog="Exit 0=PASS; 1=FAIL; 2=invalid CLI usage; 3=NO_SAME_PERIOD_SOURCE. "
               "Control amounts are whole VND; fractional whole-TB totals are exact decimal strings.",
    )
    parser.add_argument("period", help="Exact YYYY-MM, e.g. 2025-12")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1],
                        help="Repository checkout or isolated fixture root (default: script's checkout)")
    args = parser.parse_args()
    if not PERIOD.fullmatch(args.period):
        parser.error("period must be YYYY-MM with a valid month")
    try:
        code, report = reconcile(args.root, args.period)
    except (OSError, ValueError, csv.Error) as error:
        code, report = 1, {"period": args.period, "status": "FAIL", "error": str(error)}
    print(json.dumps(report, indent=2))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
