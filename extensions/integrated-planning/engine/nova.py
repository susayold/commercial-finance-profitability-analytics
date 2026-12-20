from pathlib import Path
import pandas as pd,json,calendar,datetime as dt,sys,subprocess,math,csv
from openpyxl.utils import get_column_letter as L
base=Path(sys.argv[1] if len(sys.argv)>1 else 'publish-v')/'data/finance_model/final_v1'
def read(n):
 d=pd.read_csv(base/f'fact_{n}.csv')
 d['m']=d['MonthStart' if 'MonthStart' in d else 'Period'].str[:7]
 return d[d.m.str.startswith('2025')]
sales=read('sales')
assert len(sales)==720
hist=[]
for m,g in sales.groupby('m'):
 v=g.groupby('ChannelKey')[['UnitsCorrected','NetRevenueVND','CorrectedCOGSVND']].sum().sort_index()
 o=read('opex_headcount').query('m==@m').sum(numeric_only=True)
 hist.append([*v.UnitsCorrected,*(v.NetRevenueVND/1e6),*(v.CorrectedCOGSVND/1e6),o.AverageHeadcount,(o.OPEXActualVND-o.NonPayrollOPEXVND)/1e6,o.NonPayrollOPEXVND/1e6,*[g['Allocated'+k+'VND'].sum()/1e6 for k in ('ChannelFee','TradeSpend','VariableFulfilment')]])
def annual(n,k):return float(read(n)[k+'VND'].sum()/1e6)
def endpoints(n,k):
 t=read(n).groupby('m').sum(numeric_only=True)
 return [float(t.iloc[i][j+k+'VND']/1e6) for i,j in [(0,'Opening'),(-1,'Closing')]]
ar,inv,ap=[endpoints(n+'_snapshot',k) for n,k in [('ar','AR'),('inventory','Inventory'),('ap','AP')]]
debt=read('debt_liquidity')
def bal(k):return float(debt.query('FacilityKey==@k').sort_values('m').iloc[-1].ClosingBalanceVND/1e6)
term,rcf=bal('TERM'),bal('RCF')
names='Board Drivers Revenue Cost Opex Income Capital Assets Funding Balance CashFlow Treasury Risk Review Checks Basis Events'.split()
titles=['Executive review','Planning assumptions','Sales by channel  /  PVM','Production cost','Commercial & SG&A','Profit & loss','Working capital','Fixed assets','Debt & liquidity','Balance sheet','Cash flow','13-week liquidity','Scenario lab','Performance review','Model integrity','Historical basis','Settlement calendar']
sheets={n:{} for n in names}
def put(n,r,c,*a):
 for i,x in enumerate(a):sheets[n][L(c+i)+str(r)]=x
def labels(n,s,start=5):
 for r,t in enumerate(s.split('|'),start):put(n,r,1,t)
def val(n,r,c):return sheets[n][L(c)+str(r)]
def f(n,r,s,c=2):put(n,r,c,'='+s)
params=[
('Volume growth',.06,.11,-.05),('Net price growth',.035,.05,.005),('Mix shift • WH to MP',.01,.02,0),('Material inflation',.04,.025,.10),('Direct labour inflation',.05,.04,.07),('Factory overhead inflation',.03,.02,.06),('FTE growth',.02,.03,0),('Loaded pay increase',.05,.045,.06),('Non-pay inflation',.035,.025,.05),('Channel fees / sales',.061,.058,.065),('Trade spend / sales',.034,.032,.04),('Fulfilment / sales',.0125,.012,.014),('DSO • days',46,39,61),('DIO • days',55,47,72),('DPO • days',42,45,32),('Monthly capex',185,220,130),('Annual depreciation',.12,.12,.12),('Term rate',.085,.08,.095),('Revolver rate',.075,.07,.105),('Monthly principal',100,120,65),('Minimum cash',1200,1200,1200),('Revolver limit',12000,12000,12000),('Tax proxy',.2,.2,.2),('December dividend',280,450,0),('September disposal • NBV',90,90,90),('Disposal proceeds',110,115,75),('October term financing',500,500,800)]
put('Drivers',4,1,'ACTIVE CASE','BASE','Edit B4','Blue = input','H1 locked')
put('Drivers',6,1,'Driver','BASE','UPSIDE','DOWNSIDE','CUSTOM','Active','H1 • fixed','Min','Max')
for i,(t,b,u,d) in enumerate(params):
 lo,hi=((-0.25,.4) if i<9 else (0,1)) if i not in [12,13,14,15,19,20,21,23,24,25,26] else (0,150 if i in [12,13,14] else 50000)
 if i==2:lo,hi=0,.05
 put('Drivers',7+i,1,t,b,u,d,b,f'=INDEX(B{7+i}:E{7+i},1,MATCH(B$4,B$6:E$6,0))', [0.041,.028,.006][i] if i<3 else b,lo,hi)
put('Drivers',35,1,'Input controls','=IF(AND(COUNTIF(B6:E6,B4)=1,COUNT(B7:E33)=108,SUMPRODUCT(--(F7:F33<H7:H33))+SUMPRODUCT(--(F7:F33>I7:I33))=0),"PASS","INVALID")')
ch=['General trade','Modern trade','Marketplace','D2C','Wholesale']
labels('Basis','|'.join([k+'  /  '+t for k in ['Units','Sales','Cost'] for t in ch]+['Average FTE','People cost','Other SG&A','Channel fees','Trade spend','Fulfilment']))
for i,h in enumerate(hist):
 put('Basis',4,i+2,calendar.month_abbr[i+1])
 for j,x in enumerate(h):put('Basis',5+j,i+2,float(x))
for i,(t,b,e) in enumerate([('Receivables',*ar),('Inventory',*inv),('Payables',*ap),('Closing cash',0,2050),('Closing net PPE',0,9700),('Term debt',5000,term),('RCF',2000,rcf),('Interest',0,annual('debt_liquidity','InterestExpense')),('Capex',0,annual('capex','ActualCAPEX')),('Depreciation',0,annual('capex','Depreciation'))]):
 put('Basis',28+i,1,t,b,e)
put('Basis',27,1,'FY25 • anchors','Opening','End / flow')
labels('Revenue','01    Units|'+'|'.join(ch)+'|Total units|02    Net sales|'+'|'.join(ch)+'|Net revenue|03    Growth bridge|Same period LY|Volume impact|Channel mix impact|Net price impact|Revenue bridge|YoY sales growth|Net ASP • VND|Units LY|Sales at LY prices')
labels('Cost','01    Production cost at LY rates|'+'|'.join(ch)+'|Reference cost|02    Updated cost stack|Materials • 65% base|Labour • 20% base|Overhead • 15% base|Total COGS|Unit cost • VND|COGS / net sales')
labels('Opex','01    Route to market|Channel fees|Trade investment|Variable fulfilment|Selling costs|02    People & admin|Average headcount|Loaded pay / FTE|Payroll incl. benefits|Other SG&A|Total SG&A|Operating expenses|Opex / sales')
labels('Income','01    Trading|Net sales|Cost of sales|Gross profit|Gross margin|02    Operations|Channel fees|Trade spend|Fulfilment|Payroll & benefits|Non-pay SG&A|EBITDA|EBITDA margin|Depreciation|Gain / loss on disposal|Operating profit • EBIT|EBIT margin|03    Earnings|Interest expense|Pre-tax profit|Corporate income tax|Net profit • NPAT|Net margin')
labels('Capital','01    Collections|Opening receivables|Net invoices|Cash receipts|Closing receivables|02    Stock|Opening inventory|Purchases|Cost released|Closing inventory|03    Suppliers|Opening payables|Purchases on credit|Supplier payments|Closing payables|04    Operating cycle|Net working capital|Change in NWC|DSO|DIO|DPO|Cash conversion • days')
labels('Assets','01    Net PP&E|Opening book value|Capital additions|Book value retired|Depreciation|Closing net PP&E|02    Investing|Disposal proceeds|Disposal gain / loss|Net investing cash')
labels('Funding','01    Term facility|Opening term debt|New borrowings|Principal repaid|Closing term debt|02    Revolver|Opening revolver|Draws|Repayments|Closing revolver|Unused facility|03    Debt service|Term interest|Revolver interest|Total interest|Dividends|Net financing cash|Closing gross debt|Cash floor|Peak funding gap')
labels('Balance','01    Assets|Cash & equivalents|Trade receivables|Inventory|Current assets|Property & equipment|Total assets|02    Liabilities|Trade payables|Revolving facility|Term borrowings|Total liabilities|03    Equity|Opening capital base|Retained since Jan 26|Total equity|Liabilities + equity|Balance difference|Net debt')
labels('CashFlow','01    Operating • indirect|Net earnings|Depreciation|Reverse disposal gain|Change in receivables|Change in inventory|Change in payables|Operating cash • CFO|02    Investing|Capex|Asset disposals|Investing cash • CFI|03    Financing|Term draws|Principal repayments|Revolver draws|Revolver repayments|Dividends|Financing cash • CFF|04    Liquidity|Opening cash|Net movement|Closing cash|05    Operating • direct|Customer collections|Supplier payments|Cash operating expenses|Interest paid|Tax paid|Direct CFO|Indirect less direct|Free cash flow • after capex')
labels('Checks','01    Accounting residuals|Assets less L + E|Cash roll-forward|Direct less indirect|Retained earnings|Net PP&E bridge|Debt movement|Revenue PVM|NWC bridge|Settlement vs cash|RCF vs calendar|Limit excess|Negative balances|Input violation|Absolute error total|02    Liquidity • separate alert|Unfunded cash floor gap|Integrity verdict|Liquidity verdict')
labels('Review','01    Net sales|Frozen budget|Last outlook|Actual + latest|Vs budget|Vs outlook|02    EBITDA|Frozen budget|Last outlook|Actual + latest|Vs budget|Vs outlook|03    EBITDA margin|Frozen budget|Last outlook|Actual + latest|Vs budget • Δ|Vs outlook • Δ|04    Control|Revenue attainment|EBITDA attainment')
def oracle(case,over={}):
 cash,ppe,t,q,a,i,p=2050,9700,term,rcf,ar[1],inv[1],ap[1]
 out=[]
 for m in range(24):
  v=[(sheets['Drivers']['G'+str(7+j)] if m<6 else over.get(j,x[case])) for j,x in enumerate(params)]
  h=(hist+out)[m]
  un=[(n+sum(h[:5])*v[2]*z)*(1+v[0]) for n,z in zip(h,[0,0,1,0,-1])]
  rev=[u*r/n*(1+v[1]) for u,r,n in zip(un,h[5:],h)]
  co=[u*r/n*sum((1+y)*z for y,z in zip(v[3:6],[.65,.2,.15])) for u,r,n in zip(un,h[10:],h)]
  ft=math.floor(h[15]*(1+v[6])+.5)
  pe=ft*h[16]/h[15]*(1+v[7]);ot=h[17]*(1+v[8])
  s=sum(rev);c=sum(co);op=pe+ot+s*sum(v[9:12]);eb=s-c-op
  na=min(a+s,s*v[12]/30);buy=max(0,c+c*v[13]/30-i);np=min(p+buy,buy*v[14]/30)
  rec=a+s-na;pay=p+buy-np;a,i,p=na,i+buy-c,np
  ret=min(ppe,v[24]) if m%12==8 else 0
  sale=v[25] if ret else 0
  dep=(ppe-ret)*v[16]/12;ppe+=v[15]-dep-ret
  interest=(t*v[17]+q*v[18])/12
  ebt=eb-dep+sale-ret-interest;tax=max(0,ebt)*v[22];net=ebt-tax
  delta=(v[26] if m%12==9 else 0)-min(t,v[19]);t+=delta
  div=v[23] if m%12==11 else 0
  gap=0
  for flow in [-pay*.5,rec*.5,sale-v[15],-pay*.5,rec*.5,-op,delta-div-interest-tax]:
   cash+=flow
   dr=min(max(0,v[21]-q),max(0,v[20]-cash))-min(q,max(0,cash-v[20]))
   q+=dr;cash+=dr;gap=max(gap,v[20]-cash)
  out.append([*un,*rev,*co,ft,pe,ot,s,eb,net,cash,q,rec-pay-op-interest-tax,ppe,a,i,p,gap])
 return out
cases=[oracle(j) for j in [1,2,3]]
# Static plan versions also cover H1, before the synthetic close.
def frozen(v):
 saved=[val('Drivers',r,7) for r in range(7,34)]
 for j in range(27):put('Drivers',7+j,7,v.get(j,params[j][1]))
 result=oracle(1,v)
 for j,x in enumerate(saved):put('Drivers',7+j,7,x)
 return result
budget=frozen({0:.08,1:.04,3:.03});prior=frozen({0:.05,1:.03})
put('Events',4,1,'Settlement','Receipts','Suppliers','Operating','Investing','Int. & tax','Term / div.','Cash open','RCF open','Pre-finance','Draw','Sweep','RCF close','Cash close','Gap')
def exceldate(y,m,d):return (dt.date(y,m,d)-dt.date(1899,12,30)).days
std=names[2:11]+['Review','Checks']
for m in range(24):
 c=m+9;x=L(c);prev=L(c-1) if m else 'B';ly=L(c-12) if m>=12 else L(m+2)
 d='Drivers!'+('G' if m<6 else 'F')
 def book(n,rows):
  for r,z in rows.items():f(n,r,z.replace('@',x).replace('~',prev).replace('$',d).replace('?',ly),c)
 y=2026+m//12;k=m%12+1
 for n in std:put(n,4,c,calendar.month_abbr[k]+' '+str(y)[2:]+('A' if m<6 else 'F'))
 ref=lambda n,r,b: (n+'!?'+str(r)) if m>=12 else 'Basis!?'+str(b)
 un=[ref('Revenue',6+j,5+j) for j in range(5)]
 rv=[ref('Revenue',13+j,10+j) for j in range(5)]
 for j in range(5):
  book('Revenue',{6+j:f'({un[j]}+@27*$9*{[0,0,1,0,-1][j]})*(1+$7)',13+j:f'@{6+j}*{rv[j]}/{un[j]}*(1+$8)'})
  cost='Cost!?'+str(6+j)+'*Cost!?16/Cost!?11' if m>=12 else 'Basis!?'+str(j+15)
  book('Cost',{6+j:f'Revenue!@{6+j}*{cost}/{un[j]}'})
 book('Revenue',{11:'SUM(@6:@10)',18:'SUM(@13:@17)',20:'+'.join(rv),21:'@20*(@11/@27-1)',22:'@28-@20-@21',23:'@18-@28',24:'SUM(@20:@23)',25:'@18/@20-1',26:'@18*1000000/@11',27:'+'.join(un),28:'+'.join(f'@{j+6}*{rv[j]}/{un[j]}' for j in range(5))})
 book('Cost',{11:'SUM(@6:@10)',13:'@11*65%*(1+$10)',14:'@11*20%*(1+$11)',15:'@11*15%*(1+$12)',16:'SUM(@13:@15)',17:'@16*1000000/Revenue!@11',18:'@16/Revenue!@18'})
 hc=ref('Opex',11,20)
 book('Opex',{6:'Revenue!@18*$16',7:'Revenue!@18*$17',8:'Revenue!@18*$18',9:'SUM(@6:@8)',11:'ROUND('+hc+'*(1+$13),0)',12:ref('Opex',13,21)+'/'+hc+'*(1+$14)',13:'@11*@12',14:ref('Opex',14,22)+'*(1+$15)',15:'@13+@14',16:'@9+@15',17:'@16/Revenue!@18'})
 book('Capital',{6:'~9',7:'Revenue!@18',8:'@6+@7-@9',9:'MIN(@6+@7,@7*$19/30)',11:'~14',12:'MAX(0,Cost!@16*(1+$20/30)-@11)',13:'Cost!@16',14:'@11+@12-@13',16:'~19',17:'@12',18:'@16+@17-@19',19:'MIN(@16+@17,@17*$21/30)',21:'@9+@14-@19',22:'@21-~21',23:'@9/@7*30',24:'@14/@13*30',25:'IFERROR(@19/@17*30,0)',26:'@23+@24-@25'})
 book('Assets',{6:'~10',7:'$22',8:'MIN(@6,$31)' if k==9 else '0',9:'(@6-@8)*$23/12',10:'@6+@7-@8-@9',12:'IF(@8>0,$32,0)',13:'@12-@8',14:'@12-@7'})
 start=m*7+5;end=start+6
 for j,day in enumerate([2,7,10,16,21,25,calendar.monthrange(y,k)[1]]):
  r=start+j
  put('Events',r,1,exceldate(y,k,day),*[('='+z.replace('@',x)) if z else 0 for z in ['Capital!@8/2' if j in [1,4] else '', '-Capital!@18/2' if j in [0,3] else '', '-Opex!@16' if j==5 else '', 'Assets!@14' if j==2 else '', 'Income!@23+Income!@25' if j==6 else '', 'Funding!@7-Funding!@8-Funding!@20' if j==6 else '']],f'=N{r-1}' if r>5 else '=Basis!C31',f'=M{r-1}' if r>5 else '=Basis!C34',f'=SUM(B{r}:H{r})',f'=MIN(MAX(0,{d}28-I{r}),MAX(0,{d}27-J{r}))',f'=MIN(I{r},MAX(0,J{r}-{d}27))',f'=I{r}+K{r}-L{r}',f'=J{r}+K{r}-L{r}',f'=MAX(0,{d}27-N{r})')
 book('Funding',{6:'~9',7:'$33' if k==10 else '0',8:'MIN(@6,$26)',9:'@6+@7-@8',11:'~14',12:f'SUM(Events!K{start}:K{end})',13:f'SUM(Events!L{start}:L{end})',14:'@11+@12-@13',15:'$28-@14',17:'@6*$24/12',18:'@11*$25/12',19:'@17+@18',20:'$30' if k==12 else '0',21:'@7-@8+@12-@13-@20',22:'@9+@14',23:'$27',24:f'MAX(Events!O{start}:O{end})'})
 book('Income',{6:'Revenue!@18',7:'-Cost!@16',8:'@6+@7',9:'@8/@6',11:'-Opex!@6',12:'-Opex!@7',13:'-Opex!@8',14:'-Opex!@13',15:'-Opex!@14',16:'@8+SUM(@11:@15)',17:'@16/@6',18:'-Assets!@9',19:'Assets!@13',20:'@16+@18+@19',21:'@20/@6',23:'-Funding!@19',24:'@20+@23',25:'-MAX(0,@24)*$29',26:'@24+@25',27:'@26/@6'})
 book('CashFlow',{6:'Income!@26',7:'Assets!@9',8:'-Assets!@13',9:'Capital!@6-Capital!@9',10:'Capital!@11-Capital!@14',11:'Capital!@19-Capital!@16',12:'SUM(@6:@11)',14:'-Assets!@7',15:'Assets!@12',16:'@14+@15',18:'Funding!@7',19:'-Funding!@8',20:'Funding!@12',21:'-Funding!@13',22:'-Funding!@20',23:'SUM(@18:@22)',25:'~27',26:'@12+@16+@23',27:'@25+@26',29:'Capital!@8',30:'-Capital!@18',31:'-Opex!@16',32:'Income!@23',33:'Income!@25',34:'SUM(@29:@33)',35:'@12-@34',36:'@12+@14'})
 book('Balance',{6:'CashFlow!@27',7:'Capital!@9',8:'Capital!@14',9:'SUM(@6:@8)',10:'Assets!@10',11:'@9+@10',13:'Capital!@19',14:'Funding!@14',15:'Funding!@9',16:'SUM(@13:@15)',18:'~18',19:'~19+Income!@26-Funding!@20',20:'@18+@19',21:'@16+@20',22:'@11-@21',23:'@14+@15-@6'})
 book('Checks',{6:'Balance!@22',7:'Balance!@6-Balance!~6-CashFlow!@26',8:'-CashFlow!@35',9:'Balance!@20-Balance!~20-Income!@26+Funding!@20',10:'Balance!@10-Balance!~10-Assets!@7+Assets!@8+Assets!@9',11:'Funding!@22-Funding!~22-SUM(CashFlow!@18:@21)',12:'Revenue!@18-Revenue!@24',13:'Capital!@22+SUM(CashFlow!@9:@11)',14:f'Events!N{end}-Balance!@6',15:f'Events!M{end}-Funding!@14',16:'MAX(0,-Funding!@15)',17:'MIN(0,Balance!@7:@8,Balance!@10,Balance!@13:@15,Revenue!@6:@10)',18:'--(Drivers!B35<>"PASS")',19:'SUMPRODUCT(ABS(@6:@18))',21:'Funding!@24',22:'IF(@19<0.0001,"PASS","FAIL")',23:'IF(@21>0.0001,"GAP","OK")'})
 for r,z in [(6,18),(12,19)]:
  put('Review',r,c,budget[m][z]);put('Review',r+1,c,prior[m][z])
 book('Review',{8:'Income!@6',9:'@8-@6',10:'@8-@7',14:'Income!@16',15:'@14-@12',16:'@14-@13',18:'@12/@6',19:'@13/@7',20:'@14/@8',21:'@20-@18',22:'@20-@19',24:'@8/@6',25:'@14/@12'})
for n in std:
 put(n,4,1,'VND million  /  KPI','FY25 A','FY26 E','FY27 F','H1 26 A','H2 26 F','H1 27 F','H2 27 F')
 for col,l,h in [(3,9,20),(4,21,32),(5,9,14),(6,15,20),(7,21,26),(8,27,32)]:
  for r in range(5,37):
   if 'I'+str(r) not in sheets[n]:continue
   x=L(col);a=L(l);z=L(h);rg=f'{a}{r}:{z}{r}'
   formula='SUM('+rg+')'
   if r in dict(Capital=[6,11,16],Assets=[6],Funding=[6,11],CashFlow=[25]).get(n,[]):formula=a+str(r)
   if n=='Balance' or r in dict(Capital=[9,14,19,21],Assets=[10],Funding=[9,14,15,22,23],CashFlow=[27]).get(n,[]):formula=z+str(r)
   if (n=='Checks' and r<=21) or (n=='Funding' and r==24):formula=f'MAX(MAX({rg}),-MIN({rg}))'
   if n=='Opex' and r==11:formula=f'AVERAGE({rg})'
   if n=='Opex' and r==12:formula=f'{x}13/{x}11/{h-l+1}'
   if n=='Capital' and r in [23,24,25]:formula=f'IFERROR({x}{[9,14,19][r-23]}/{x}{[7,13,17][r-23]}*{30*(h-l+1)},0)'
   if r in dict(Income=[9,17,21,27],Revenue=[25,26],Cost=[17,18],Opex=[17],Review=[18,19,20,21,22,24,25],Checks=[22,23],Capital=[26]).get(n,[]):formula=__import__('re').sub('I(?=[0-9])',x,val(n,r,9)[1:])
   f(n,r,formula,col)
def past(n,values):
 for r,t in values.items():f(n,r,t)
def basis(r):return f'SUM(Basis!B{r}:M{r})'
past('Revenue',{**{6+i:basis(5+i) for i in range(5)},**{13+i:basis(10+i) for i in range(5)},11:'SUM(B6:B10)',18:'SUM(B13:B17)',26:'B18*1000000/B11'})
past('Cost',{**{6+i:basis(15+i) for i in range(5)},11:'SUM(B6:B10)',13:'B11*65%',14:'B11*20%',15:'B11*15%',16:'B11',17:'B16*1000000/Revenue!B11',18:'B16/Revenue!B18'})
past('Opex',{6:basis(23),7:basis(24),8:basis(25),9:'SUM(B6:B8)',11:'AVERAGE(Basis!B20:M20)',12:'B13/B11/12',13:basis(21),14:basis(22),15:'B13+B14',16:'B9+B15',17:'B16/Revenue!B18'})
past('Capital',{6:'Basis!B28',7:'Revenue!B18',8:'B6+B7-B9',9:'Basis!C28',11:'Basis!B29',12:'B13+B14-B11',13:'Cost!B16',14:'Basis!C29',16:'Basis!B30',17:'B12',18:'B16+B17-B19',19:'Basis!C30',21:'B9+B14-B19',22:'B21-B6-B11+B16',23:'B9/B7*360',24:'B14/B13*360',25:'B19/B17*360',26:'B23+B24-B25'})
past('Assets',{6:'B10-B7+B9',7:'Basis!C36',8:'0',9:'Basis!C37',10:'Basis!C32',12:'0',13:'0',14:'-B7'})
past('Funding',{6:'Basis!B33',7:'0',8:'B6-B9',9:'Basis!C33',11:'Basis!B34',12:'0',13:'B11-B14',14:'Basis!C34',19:'Basis!C35',20:'0',21:'-B8-B13',22:'B9+B14'})
for n in ['CashFlow','Income','Balance']:
 for r in range(5,37):
  if 'I'+str(r) in sheets[n]:f(n,r,__import__('re').sub('I(?=[0-9])','B',val(n,r,9)[1:]).replace('Drivers!G29','20%'))
past('CashFlow',{25:'B27-B26',27:'Basis!C31'})
past('Balance',{18:'B11-B16',19:'0'})
put('Treasury',4,1,'Q3 2026  /  VND m',*[f'W{i:02}' for i in range(1,14)],'Stub','Q3 total')
labels('Treasury','From|Through|01    Operating|Collections|Supplier payments|OpEx payments|Interest + tax|Operating cash|02    Capital flows|Investing|Term debt less dividends|Credit draws|Credit sweep|Financing cash|03    Cash position|Opening balance|Net movement|Closing balance|Peak uncovered gap|Cash vs Q3 close')
for c in range(2,16):
 x=L(c);a=exceldate(2026,7,1)+(c-2)*7;b=min(a+6,exceldate(2026,9,30))
 put('Treasury',5,c,a);put('Treasury',6,c,b)
 for r,q in [(8,'B'),(9,'C'),(10,'D'),(11,'F'),(14,'E'),(15,'G'),(16,'K'),(17,'L')]:
  f('Treasury',r,('-' if r==17 else '')+f'SUMIFS(Events!{q}47:{q}67,Events!A47:A67,">="&{x}5,Events!A47:A67,"<="&{x}6)',c)
 for r,t in {12:'SUM(@8:@11)',18:'SUM(@15:@17)',20:'CashFlow!N27' if c==2 else L(c-1)+'22',21:'@12+@14+@18',22:'@20+@21',23:'MAX(0,Drivers!F27-@20'+''.join(',Events!O'+str(j) for j in range(47,68) if a<=val('Events',j,1)<=b)+')'}.items():f('Treasury',r,t.replace('@',x),c)
for r in [5,6,8,9,10,11,12,14,15,16,17,18,20,21,22,23,24]:
 f('Treasury',r,{5:'B5',6:'O6',20:'B20',22:'O22',23:'MAX(B23:O23)',24:'P22-CashFlow!Q27'}.get(r,f'SUM(B{r}:O{r})'),16)
put('Checks',25,1,'Q3 weekly tie','=Treasury!P24','Overall','=IFERROR(IF(AND(MAX(C19:D19)<0.0001,ABS(B25)<0.0001),"PASS","FAIL"),"ERROR")')
put('Risk',4,1,'FY27  /  VND m','Sales','EBITDA','Net profit','CFO','Cash','RCF','Max gap')
for r,case in enumerate(cases,5):
 put('Risk',r,1,['BASE','UPSIDE','DOWNSIDE'][r-5],*[sum(line[j] for line in case[12:]) for j in (18,19,20,23)],case[-1][21],case[-1][22],max(line[28] for line in case[12:]))
put('Risk',8,1,'LIVE • selection','=Income!D6','=Income!D16','=Income!D26','=CashFlow!D12','=Balance!D6','=Balance!D14','=Funding!D24')
put('Risk',11,1,'Materials ↓    ASP →',-.06,-.04,-.02,0,.02,.04,.06)
for i in range(7):
 put('Risk',12+i,1,(i-3)*.03)
 for j in range(2,9):f('Risk',12+i,f'Income!D16+(Income!D6-Opex!D9)*{L(j)}11-Cost!D13*A{12+i}',j)
put('Risk',21,1,'Break-even price Δ','=-Income!D16/(Income!D6-Opex!D9)','Raw cost Δ','=Income!D16/Cost!D13')
put('Board',4,1,'=Drivers!B4','FY27 F','','=Checks!D25','','','', '=Checks!D23')
for r,z in enumerate(['Sales','Gross margin','EBITDA','EBITDA margin','Net profit','Operating cash','Net cash change','Closing cash','Net debt','Cash cycle • days','Peak funding gap'],11):
 put('Board',r,1,z)
 n,j=[('Income',6),('Income',9),('Income',16),('Income',17),('Income',26),('CashFlow',12),('CashFlow',26),('Balance',6),('Balance',23),('Capital',26),('Funding',24)][r-11]
 for c in range(2,9):
  if r!=21 or c!=2:f('Board',r,n+'!'+L(c)+str(j),c)
put('Board',10,1,'Management lens','FY25 A','FY26 E','FY27 F','H1 26 A','H2 26 F','H1 27 F','H2 27 F')
for j,(t,n,r) in enumerate([('NET SALES','Income',6),('EBITDA','Income',16),('OPERATING CASH','CashFlow',12),('CLOSING CASH','Balance',6)]):
 put('Board',5,j*2+1,t);f('Board',6,n+'!D'+str(r),j*2+1)
put('Board',23,1,'Cash by activity','H1 26 A','H2 26 F','FY26 E','FY27 F','Sales','EBITDA','NPAT')
for r,k in enumerate([12,16,23],24):
 put('Board',r,1,['Operating','Investing','Financing'][r-24],*['=CashFlow!'+j+str(k) for j in 'EFCD'])
for r,c in enumerate('BCD',24):put('Board',r,6,*[f'=Income!{c}{j}' for j in [6,16,26]])
json.dump(dict(data=sheets,titles=titles),open('spec.json','w'),ensure_ascii=True)

