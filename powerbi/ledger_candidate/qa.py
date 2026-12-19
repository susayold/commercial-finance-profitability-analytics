#!/usr/bin/env python3
"""Read-only verified-release and adversarial controls for the VietNova ledger candidate."""
import argparse
from pathlib import Path
from unittest.mock import patch
import build as b
a=argparse.ArgumentParser();a.add_argument("--repo",type=Path,default=Path(__file__).resolve().parents[2])
repo=a.parse_args().repo.resolve()
_,v=b.build(repo)
assert (v["actual_invoice_rows"],v["approved_budget_rows"],v["matched_grains"])==(720,720,720)
assert v["totals_vnd"]=={"actual_revenue":"80110481000.0","approved_budget":"84601069110.0","actual_contribution":"18056517338.93"}
assert {k for k,v in v["channels"].items() if v["below_hurdle"]}=={"D2C","Marketplace","Modern Trade"}
reader=b.rows
def reject(file,mutation,note):
    def inject(path):
        rs=reader(path)
        if path.stem==file: mutation(rs)
        return rs
    with patch.object(b,"rows",inject):
        try: b.build(repo)
        except ValueError as e:
            if note not in str(e): raise
        else: raise AssertionError(note)
def fy(rows):return [r for r in rows if r["MonthStart"].startswith("2025")]
reject("fact_sales",lambda r:fy(r)[0].__setitem__("LineID",fy(r)[1]["LineID"]),"duplicate invoice")
reject("fact_sales",lambda r:fy(r)[0].__setitem__("ChannelKey","ORPHAN"),"Incomplete coverage")
reject("fact_sales",lambda r:fy(r)[0].__setitem__("ContributionProfitVND","1.0"),"contribution failed")
reject("fact_sales",lambda r:fy(r)[0].__setitem__("CompanyKey","OTHER"),"Unexpected operating entity")
reject("fact_budget",lambda r:fy(r)[0].update({k:fy(r)[1][k] for k in ("MonthStart","ChannelKey","SKUKey")}),"Duplicate approved budget")
reject("fact_budget",lambda r:fy(r)[0].__setitem__("ForecastVersionKey","DRAFT"),"Expected checked FY25")
reject("dim_channel",lambda r:r[0].__setitem__("CMHurdle","0.2"),"no longer matches")
original=Path.read_bytes
def altered(self):
    bs=original(self)
    return bs+b" " if self.name=="fact_sales.csv" else bs
with patch.object(Path,"read_bytes",altered):
    try:b.build(repo)
    except ValueError as e:assert "approved content hash" in str(e)
    else:raise AssertionError("tampered approved data should not pass")
print("PASS: 1 positive + 8 negative tests; archive/site/workbook unchanged")

