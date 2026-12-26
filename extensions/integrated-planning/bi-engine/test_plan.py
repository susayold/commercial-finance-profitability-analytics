import json,sys,hashlib,math,itertools,csv
from pathlib import Path
d=json.load(open('biqa.json'));snap=json.load(open('snap.json'))['snapshots']
refs=d['refs'];tables=d['tables'];ms=d['measures']
queries=[];checks=[]
def make(axis,keys,expect,title,case=True):
 cols=["'Selection'[Scenario]"] if case else []
 if axis:cols+=["'"+t.split('.')[0]+"'["+t.split('.')[1]+"]" for t in axis.split('|')]
 query='EVALUATE SUMMARIZECOLUMNS('+','.join(cols+[f'"x{i}",[{k}]' for i,k in enumerate(keys)])+') ORDER BY '+','.join(cols)
 queries.append(query)
 checks.append((title,expect,keys))
for t,ax in [('Plan','Period'),('Weekly','Week')]:
 rows=tables[t][1]
 keys=[k for k,v in refs.items() if v[0]==t]
 for z in range(0,len(keys),14):
  subset=keys[z:z+14]
  make(t+'.'+ax,subset,[[*r[:2],*r[(4 if t=='Plan' else 2)+z:(4 if t=='Plan' else 2)+z+len(subset)]] for r in rows],t)
keys=[k for k,(t,s,r,agg,col) in refs.items() if t=='Plan' and s!='Drivers']
keysFY=keys.copy()
for z in range(0,len(keys),22):
 subset=keys[z:z+22]
 make('Plan.Fiscal',subset,[[case,str(2026+y),*[a[refs[k][1]][refs[k][2]-1][2+y] for k in subset]] for case,a in snap.items() for y in range(2)],'FY')
make('Weekly.Week',['Week cash','Week gap'],[r[:2]+[r[-2],r[-1]] for r in tables['Weekly'][1]],'Treasury')
make(None,['Week cash','Week gap','Week CFO','Week CFI','Week CFF','Failed months','Liquidity months','Active case'],[[c,*[a['Treasury'][j-1][15] for j in [22,23,12,14,18]],0,sum(x>0.0001 for x in a['Funding'][23][8:32]),c] for c,a in snap.items()],'Q3 and checks')
for t,ax in [('Stress','PriceShock'),('Inputs','Driver'),('Outlook','Version')]:
 keys=[k for k,m in ms.items() if m==t]
 make(t+'.'+ax,keys,tables[t][1],t,t!='Outlook')
 if t=='Outlook':make(None,keys,tables[t][1],'Case cards')
for year in [2026,2027]:
 for half in [0,1]:
  lo=half*6+1;hi=lo+5
  for z in range(0,len(keysFY),30):
   subset=keysFY[z:z+30]
   make(None,subset,[[case,*[a[refs[k][1]][refs[k][2]-1][4+(year-2026)*2+half] for k in subset]] for case,a in snap.items()],str(year)+' H'+str(half+1))
   queries[-1]=queries[-1].replace('Scenario],',f'''Scenario],FILTER(ALL('Plan'[Period]),'Plan'[Period]>="{year}-{lo:02}" && 'Plan'[Period]<="{year}-{hi:02}"),''',1)
make(None,['Sales','EBITDA','CFO','Cash','Assets','Net debt','Gross margin','Peak gap','Cash close','Headcount','Units sold','Net ASP'],[[c,*[sum(t[s][n-1][2:4]) for s,n in [('Income',6),('Income',16),('CashFlow',12)]],*[t['Balance'][n-1][3] for n in [6,11,23]],sum(t['Income'][7][2:4])/sum(t['Income'][5][2:4]),max(t['Funding'][23][2:4]),t['CashFlow'][26][3],sum(t['Opex'][10][2:4])/2,sum(t['Revenue'][10][2:4]),sum(t['Income'][5][2:4])*1e6/sum(t['Revenue'][10][2:4])] for c,t in snap.items()],'24 months')
def validate():
 root=Path('PowerBI/Finance.Report/definition/pages')
 ids=json.loads((root/'pages.json').read_text())['pageOrder']
 assert len(set(ids))==15
 bound=set()
 for pid in ids:
  boxes=[];small=0
  for f in (root/pid).glob('visuals/*/visual.json'):
   item=json.loads(f.read_text(encoding='utf8'));v=item['visual'];p=item['position']
   x,y,w,h=[p[k] for k in ('x','y','width','height')]
   assert 0<=x<x+w<=1440 and 0<=y<y+h<=900
   assert all(x+w<=a or x>=b or y+h<=c or y>=e for a,b,c,e in boxes)
   boxes.append((x,x+w,y,y+h))
   small+=int(y==136 and v['visualType'] in ['lineChart','clusteredColumnChart'])
   for st in v.get('query',{}).get('queryState',{}).values():
    for proj in st['projections']:
     kind,expr=next(iter(proj['field'].items()))
     t=expr['Expression']['SourceRef']['Entity'];k=expr['Property']
     if kind=='Measure':assert ms[k]==t;bound.add(k)
     else:assert k in [col for col,tp in tables[t][0]]
  assert small==4 and len(boxes)==27
 print('Bound',len(bound),'Unused',set(ms)-bound)
validate()
Path('queries.json').write_text(json.dumps(queries))
print('DAX queries',len(queries))
if 'compare' in sys.argv:
 results=json.load(open('resultsv.json',encoding='utf-8-sig'))
 if len(results)!=len(checks):
  raise ValueError(f"Expected {len(checks)} DAX results, received {len(results)}")
 out=[];bad=[]
 for i,(name,expected,keys) in enumerate(checks):
  actual=results[i]
  errors=[];n=len(expected[0])-len(keys)
  width=n+len(keys)
  if any(len(row)!=width for row in actual+expected):
   raise ValueError(f"Query {i+1} {name} expects {width} columns")
  index={tuple(row[:n]):row for row in actual}
  wanted={tuple(row[:n]) for row in expected}
  if len(index)!=len(actual) or len(wanted)!=len(expected) or index.keys()!=wanted:
   raise ValueError(f"Query {i+1} {name} has duplicate or mismatched keys")
  for row in expected:
   result=index[tuple(row[:n])]
   for k,x,y in zip(keys,row[n:],result[n:]):
    delta=0 if x==y else abs(x-y)
    if not math.isfinite(delta) or delta>1e-6:bad.append((i,k,row[:n],x,y))
    errors.append(delta)
  out.append([i+1,name,len(actual),len(keys),len(errors),max(errors)])
 print('compared',sum(r[4] for r in out),'max',max(r[-1] for r in out),'bad',len(bad),bad[:5])
 if bad:raise ValueError(f"{len(bad)} DAX values failed reconciliation")
 with open('desktop-validation.csv','w',newline='') as f:
  writer=csv.writer(f);writer.writerow(['query','grain','rows','metrics','comparisons','max_abs_error']);writer.writerows(out)

