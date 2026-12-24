"""VietNova investment choice versus funding capacity. Read-only workbook review."""
from __future__ import annotations
import argparse, calendar, hashlib, json, math
from pathlib import Path
import openpyxl

PIN='c13a1b6a49185c217bd6a9e2c0d47e53e7687a1d116bcb63a85a1633fb1e471f'
MONTHCOLS='U V W X Y Z AA AB AC AD AE AF'.split()
PROFILES={'defer':{},'full-now':{'Warehouse':0,'D2C':0},
          'warehouse-now-d2c-jul':{'Warehouse':0,'D2C':6},
          'd2c-now-warehouse-jul':{'D2C':0,'Warehouse':6}}
def require(ok,msg):
    if not ok: raise ValueError(msg)

def read_locked(path):
    require(hashlib.sha256(path.read_bytes()).hexdigest()==PIN,'source changed; revalidate and freeze before comparison')
    w=openpyxl.load_workbook(path,read_only=True,data_only=True)
    try:
        def v(s,a): return w[s][a].value
        def number(s,a):
            n=v(s,a);require(type(n) in (float,int) and math.isfinite(n),f'missing/nonfinite: {s}!{a}');return n
        require(v('Drivers','B4')=='BASE','wrong active case')
        flows={}
        for row,name in ((6,'Warehouse'),(7,'D2C')):
            require(v('Projects',f'A{row}')==name,'project row moved')
            flows[name]=[number('Projects',f'{c}{row}') for c in 'BCDEFG']
        months=[]
        for i,c in enumerate(MONTHCOLS,1):
            require(v('CashFlow',c+'4')==calendar.month_abbr[i]+' 27F','unexpected period header')
            months.append((number('CashFlow',c+'25'),number('CashFlow',c+'27')))
        return dict(flows=flows,wacc=number('Policy','B9'),ceiling=number('Policy','B12'),
                    floor=number('Drivers','B27'),months=months,book_npv=number('Choice','F11'),
                    book_spend=number('Investment','B6'),book_gate=v('Investment','B10'))
    finally: w.close()

def review(model,starts):
    require(set(starts)<=set(model['flows']),'project outside case study')
    require(all(type(m) is int and 0<=m<12 for m in starts.values()),'start outside FY27')
    months=model['months'];require(len(months)==12,'missing FY27 monthly pair')
    require(all(len(row)==2 and all(type(v) in (int,float) and math.isfinite(v) for v in row) for row in months),'missing monthly cash')
    require(all(abs(months[i-1][1]-months[i][0])<1e-5 for i in range(1,12)),'broken baseline continuity')
    wacc=model['wacc'];floor=model['floor'];ceiling=model['ceiling']
    require(math.isfinite(wacc) and wacc>=0 and math.isfinite(floor) and floor>=0 and math.isfinite(ceiling) and ceiling>=0,'invalid policy inputs')
    changes={};outlays={};pv=spend=0
    for project,start in starts.items():
        flow=model['flows'][project]
        require(len(flow)==6 and all(type(v) in (int,float) and math.isfinite(v) for v in flow) and flow[0]<0 and min(flow[1:])>=0,'invalid project schedule')
        spend-=flow[0];outlays[start]=outlays.get(start,0)+flow[0]
        for year,amount in enumerate(flow):
            t=start+year*12
            pv+=amount/(1+wacc)**(t/12)
            if year: changes[t]=changes.get(t,0)+amount
    running=0.;rows=[];first=None;low=None
    for m,(op,cl) in enumerate(months):
        running+=outlays.get(m,0)
        start_headroom=op+running-floor
        before_receipts=cl+running-floor
        running+=changes.get(m+1,0)
        end_headroom=cl+running-floor
        worst=min(start_headroom,before_receipts,end_headroom)
        if worst < -1e-6 and first is None: first=f'2027-{m+1:02}'
        low=worst if low is None else min(low,worst)
        rows.append({'month':f'2027-{m+1:02}','outlay':round(-outlays.get(m,0),2),
            'year_end_receipts':round(changes.get(m+1,0),2),'start_after_outlay':round(start_headroom,2),
            'end_before_project_receipts':round(before_receipts,2),'end_after_project_receipts':round(end_headroom,2)})
    result='DEFER_NO_COMMITMENT' if not starts else (
        'HOLD_CASH_FLOOR' if first else 'HOLD_CAPITAL_CEILING' if spend>ceiling else 'HOLD_FUNDING_EVIDENCE')
    return dict(status=result,total_spend=spend,npv_at_jan27=round(pv,3),
        ceiling_headroom=round(ceiling-spend,3),first_fy27_breach=first,
        max_fy27_unfunded=max(0,round(-low,3)),months=rows)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--workbook',type=Path,default=Path(__file__).resolve().parent.parent/'delivery/Strategy.xlsx')
    ap.add_argument('--monthly',action='store_true');a=ap.parse_args()
    try:
        data=read_locked(a.workbook);out={name:review(data,s) for name,s in PROFILES.items()}
        require(abs(out['full-now']['npv_at_jan27']-data['book_npv'])<.001 and out['full-now']['total_spend']==data['book_spend'] and data['book_gate']=='HOLD','shortlist or release failed source parity')
        if not a.monthly:
            for r in out.values():r.pop('months')
        print(json.dumps({'basis':'cached BASE, VND million; no incremental funding','workbook_release':data['book_gate'],'scenarios':out},indent=2))
    except (ValueError,KeyError,OSError) as exc:
        print(json.dumps({'status':'HOLD_INPUT','reason':str(exc)}));return 2
    return 0
if __name__=='__main__': raise SystemExit(main())
