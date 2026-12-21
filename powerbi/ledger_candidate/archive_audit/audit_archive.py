#!/usr/bin/env python3
"""Read-only audit of the archived VietNova final Power BI model and its approved data."""
import argparse, collections, csv, datetime as dt, hashlib, json, re
from pathlib import Path
from decimal import Decimal
def read_csv(p):
    with p.open(newline="",encoding="utf-8-sig") as f:return list(csv.DictReader(f))
def audit(repo):
    root=repo/"powerbi/data/final_v1"
    p=repo/"powerbi/final/VNFinance_Commercial_Finance_FINAL"
    stem="VNFinance_Commercial_Finance_FINAL"
    model=p/(stem+".SemanticModel")/"definition"
    tables={}
    for path in sorted((model/"tables").glob("*.tmdl")):
        src=path.read_text(encoding="utf-8")
        filename=re.search(r'\\+([^"\\]+\.csv)"',src).group(1)
        cols=re.findall(r"^\tcolumn ([^\n]+)\n((?:\t\t[^\n]*\n)*)",src,re.M)
        meta={name.strip("'"):body for name,body in cols}
        tables[path.stem]=(read_csv(root/filename),meta)
    def values(table,key):return [r[key] for r in tables[table][0]]
    def dtype(table,key):return re.search(r'^\t\tdataType: (\w+)$',tables[table][1][key],re.M).group(1)
    archive_wrong=[];candidate_blocks=[];relations=[]
    rt=(model/"relationships.tmdl").read_text(encoding="utf-8")
    for match in re.finditer(r"^relationship (\S+)\n((?:\t[^\n]+\n)+)",rt,re.M):
        label,block=match.groups()
        ft,fc=re.search(r"fromColumn: (\w+)\.(\w+)",block).groups()
        tt,tc=re.search(r"toColumn: (\w+)\.(\w+)",block).groups()
        a=values(ft,fc); b=values(tt,tc)
        one_explicit=re.search(r"toCardinality: (\w+)",block)
        gate=one_explicit.group(1).lower() if one_explicit else "one"
        if gate=="one" and len(b)!=len(set(b)):
            archive_wrong.append({"relationship":label,"archive_to":tt+"."+tc,"distinct":len(set(b)),"rows":len(b)})
        relations.append(label)
        # Orientation is a diagnostic proposal only: fact foreign key From -> lookup To.
        if not ft.startswith("Dim_") or len(a)!=len(set(a)) or '' in a or (set(b)-set(a)) or dtype(ft,fc)!=dtype(tt,tc):
            candidate_blocks.append(label)
    invalid_sorts=[];invalid_keys=[]
    for tab,(rows,cols) in tables.items():
        for col,body in cols.items():
            sb=re.search(r"^\t\tsortByColumn: ([^\n]+)$",body,re.M)
            if sb and sb[1].strip("'") not in cols:invalid_sorts.append(tab+"."+col+" -> "+sb[1])
            if re.search(r"^\t\tisKey$",body,re.M):
                vals=[r[col] for r in rows]
                if len(vals)!=len(set(vals)) or "" in vals:invalid_keys.append(tab+"."+col)
    raw_mismatch=[];manifest_counter=collections.Counter()
    for item in read_csv(root/"source_manifest.csv"):
        raw=(root/item["FileName"]).read_bytes()
        expected=item["SHA256"].lower()
        check=lambda bs:hashlib.sha256(bs).hexdigest()==expected
        if check(raw):manifest_counter["exact"]+=1
        elif check(raw.replace(b"\r\n",b"\n").replace(b"\n",b"\r\n")):manifest_counter["CRLF_canonical"]+=1
        else:raw_mismatch.append(item["FileName"])
    dates=[dt.date.fromisoformat(s) for s in values("Dim_Date","Date")]
    span=(max(dates)-min(dates)).days+1
    fy=lambda row:row["MonthStart"].startswith("2025-")
    sales=[x for x in tables["Sales"][0] if fy(x)]
    approved=[x for x in tables["Fact_Budget"][0] if fy(x) and (x["ScenarioKey"],x["ForecastVersionKey"])==("BUDGET","FY_BASE")]
    key=lambda r:(r["MonthStart"],r["ChannelKey"],r["SKUKey"])
    sc={key(x) for x in sales};bc={key(x) for x in approved}
    if len({r["LineID"] for r in sales})!=len(sales) or len(bc)!=len(approved) or sc!=bc:
        raise ValueError("Current controlled FY25 comparison grain changed or no longer joins one-to-one after aggregation")
    # Mutation: re-key BUDGET SKU without touching its amount; totals do not catch the defect.
    stage=[dict(row) for row in approved]
    a,b=next((a,b) for a,b in zip(stage,stage[1:]) if a["MonthStart"]==b["MonthStart"] and a["ChannelKey"]==b["ChannelKey"] and a["SKUKey"]!=b["SKUKey"])
    total=lambda rows:sum(Decimal(r["BudgetRevenueVND"]) for r in rows)
    a["SKUKey"]=b["SKUKey"]
    new={key(x) for x in stage}
    if total(approved)!=total(stage) or not (len(new)<len(stage) and len(sc-new)==1):
        raise ValueError("Rekey drill did not yield duplicate + missing grain with unchanged totals")
    output={
      "archive_relationships":len(relations),"archive_wrong_nonunique_to":len(archive_wrong),"sample_wrong":archive_wrong[:3],
      "candidate_reversed_relationship_or_data_blockers":candidate_blocks,
      "missing_referenced_sort_targets":invalid_sorts,
      "nonunique_isKey_columns":invalid_keys,
      "date_rows":len(dates),"elapsed_date_count":span,"daily_dates_without_rows":span-len(dates),
      "dateadd_using_sparse_month_dates":any("DATEADD ( Dim_Date[Date]" in p.read_text(encoding="utf-8") for p in (model/"tables").glob("*.tmdl")),
      "manifest":dict(manifest_counter),"manifest_mismatch_beyond_crlf":raw_mismatch,
      "FY25":{"sales":len(sales),"approved_budget":len(approved),"matched_grain":len(sc&bc),"rekey_unchanged_budget_total":True,"rekey_duplicate":len(stage)-len(new),"rekey_missing":len(sc-new)},
      "change":"none; audit only","archive_release":"OUT_OF_ACTIVE_SCOPE","native_Desktop":"not verified"
    }
    return output
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--repo",required=True,type=Path)
    print(json.dumps(audit(ap.parse_args().repo),indent=2))

