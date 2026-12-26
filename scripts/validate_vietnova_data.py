#!/usr/bin/env python3
"""Validate VietNova generated CSVs using finance control equations."""
from __future__ import annotations
import argparse, csv, json, math
from collections import defaultdict
from pathlib import Path
from datetime import date

def read(path):
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))

def n(row, key):
    value = float(row[key])
    if not math.isfinite(value):
        raise ValueError(f"Invalid {key}")
    return value

def validate_panel(table, rows, keys, months, count):
    seen = set()
    entities = set()
    for r in rows:
        key = tuple(r[k].strip() for k in keys)
        period = r["month"]
        if not all(key) or period not in months or (period,key) in seen:
            raise ValueError(f"{table}: invalid or duplicate key {period} {key}")
        seen.add((period,key))
        entities.add(key)
    if len(entities) != count or len(seen) != len(months)*count:
        raise ValueError(f"{table}: incomplete panel, expected {count} entities across {len(months)} months")
    rows.sort(key=lambda row: row["month"])

def validate_sales(rows, months, manifest):
    periods = sorted(date.fromisoformat(x) for x in months)
    if any(d.day != 1 for d in periods) or any(
        (b.year-a.year)*12+b.month-a.month != 1 for a,b in zip(periods,periods[1:])
    ):
        raise ValueError("Sales months must be consecutive month starts")
    for row in rows:
        if date.fromisoformat(row['date']).replace(day=1).isoformat() != row['month']:
            raise ValueError("Sales date outside reporting period")
    # The v1 generator has one sales line per SKU, channel and month.
    for field,count in [('sku_id',manifest['sku_count']), ('channel_id',manifest['channel_count'])]:
        if len({r[field] for r in rows}) != count:
            raise ValueError("Unexpected sales dimension: "+field)
    validate_panel("sales_fact.csv", rows, ["sku_id","channel_id"], months,
                   manifest['sku_count'] * manifest['channel_count'])


def master_index(rows, field, count):
    index = {row[field]: row for row in rows}
    if len(index) != count or len(index) != len(rows) or any(
        not key or key != key.strip() for key in index
    ):
        raise ValueError(f"Invalid or duplicate master key: {field}")
    return index


def reconcile_sales(sales, receivables, products, customers, channels):
    # The synthetic v1 contract records gross sales at list price and
    # invoices net of returns and discounts, in whole VND.
    billed = defaultdict(int)
    for row in sales:
        sku, customer = row["sku_id"], row["customer_id"]
        if sku not in products or customer not in customers or row["channel_id"] not in channels:
            raise ValueError(f"Unknown sales dimension on {row['line_id']}")
        if row["region"] != customers[customer]["region"]:
            raise ValueError(f"Customer region mismatch on {row['line_id']}")
        price = n(products[sku], "list_price")
        units, gross, discount, returns, net = (
            n(row, key) for key in ("units", "gross_sales", "discount", "returns", "net_sales")
        )
        if price <= 0 or any(x < 0 or not x.is_integer()
                             for x in (price, units, gross, discount, returns, net)):
            raise ValueError(f"Invalid sales quantity or amount on {row['line_id']}")
        if gross != units * price:
            raise ValueError(f"Gross sales mismatch on {row['line_id']}")
        billed[row["month"], customer] += int(net)
    for row in receivables:
        key = row["month"], row["customer_id"]
        if key[1] not in customers or n(row, "invoiced") != billed.pop(key, 0):
            raise ValueError(f"Receivables differ from net sales for {key}")
    if billed:
        raise ValueError(f"Missing receivables for {next(iter(billed))}")


def inventory_close(row, opening):
    cost = n(row,"unit_cost")
    closing = n(row,"closing_units")
    if cost <= 0 or closing < 0:
        raise ValueError("Invalid inventory cost or balance")
    if abs(n(row,"inventory_value") - closing * cost) > 0.5:
        raise ValueError("Inventory value differs from quantity times cost")
    return opening+n(row,"receipts_units")-n(row,"sales_units")-n(row,"expiry_writeoff")/cost


def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--input-dir",type=Path,required=True); args=ap.parse_args()
    checks=[]; errors=[]
    sales=read(args.input_dir/"sales_fact.csv")
    manifest=json.loads((args.input_dir/'manifest.json').read_text(encoding='utf-8'))
    months = {row['month'] for row in sales}
    if not sales or len(months) != manifest['months'] or not all(months):
        raise ValueError('Missing sales periods')
    if len({row['line_id'] for row in sales if row['line_id'].strip()}) != len(sales):
        raise ValueError('Duplicate or missing sales line')
    validate_sales(sales,months,manifest)
    ar = read(args.input_dir/"receivables.csv")
    reconcile_sales(sales, ar,
                    master_index(read(args.input_dir/"product_master.csv"), "sku_id", manifest["sku_count"]),
                    master_index(read(args.input_dir/"customer_master.csv"), "customer_id", manifest["customer_count"]),
                    master_index(read(args.input_dir/"channel_master.csv"), "channel_id", manifest["channel_count"]))
    # Entity counts in the v1 generator contract, independent of the files under test.
    expected = {'debt.csv':2, 'inventory.csv':2*manifest['sku_count'],
                'payables.csv':4, 'receivables.csv':manifest['customer_count']}
    for i,r in enumerate(sales,1):
        checks.append("sales_net")
        if abs(n(r,"net_sales")-(n(r,"gross_sales")-n(r,"discount")-n(r,"returns")))>0.5: errors.append(f"sales_net row {i}")
        if abs(n(r,"contribution_margin")-(n(r,"net_sales")-n(r,"cogs")-n(r,"freight")-n(r,"payment_fee")-n(r,"commission")-n(r,"trade_spend")))>0.5: errors.append(f"contribution_margin row {i}")
    for table,keys in [("inventory.csv",("warehouse_id","sku_id")),("receivables.csv",("customer_id",)),("payables.csv",("supplier_id",)),("debt.csv",("facility_id",))]:
        rows = ar if table == "receivables.csv" else read(args.input_dir/table)
        prior = {}
        validate_panel(table, rows, keys, months, expected[table])
        for i,r in enumerate(rows,1):
            k=tuple(r[x].strip() for x in keys); opening=n(r,{"inventory.csv":"opening_units","receivables.csv":"opening_ar","payables.csv":"opening_ap","debt.csv":"opening_balance"}[table])
            if k in prior and abs(opening-prior[k])>0.5: errors.append(f"{table} opening continuity row {i}")
            if table=="inventory.csv": close=inventory_close(r, opening)
            elif table=="receivables.csv": close=opening+n(r,"invoiced")-n(r,"cash_collected")-n(r,"credit_note")
            elif table=="payables.csv": close=opening+n(r,"purchases")-n(r,"cash_paid")
            else: close=opening+n(r,"drawdown")-n(r,"repayment")
            # AR and AP round opening, payment and closing independently to whole VND.
            tolerance = 1.5 if table in ("receivables.csv","payables.csv") else 0.5
            if abs(close-n(r,{"inventory.csv":"closing_units","receivables.csv":"closing_ar","payables.csv":"closing_ap","debt.csv":"closing_balance"}[table]))>tolerance: errors.append(f"{table} rollforward row {i}")
            prior[k]=n(r,{"inventory.csv":"closing_units","receivables.csv":"closing_ar","payables.csv":"closing_ap","debt.csv":"closing_balance"}[table])
            checks.append(table)
    if len(sales)!=manifest["sales_fact_rows"]: errors.append("manifest sales_fact_rows mismatch")
    result={"dataset_version":manifest["dataset_version"],"seed":manifest["seed"],"sales_rows":len(sales),"checks":len(checks),"error_count":len(errors),"errors":errors[:100],"status":"PASS" if not errors else "FAIL"}
    print(json.dumps(result,indent=2))
    return 0 if not errors else 1
if __name__=="__main__":
    try:
        raise SystemExit(main())
    except (KeyError, ValueError, TypeError, OSError) as error:
        print(json.dumps({"status":"FAIL", "errors":[str(error)]}))
        raise SystemExit(1)
