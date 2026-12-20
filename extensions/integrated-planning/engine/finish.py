import win32com.client as win
from pathlib import Path
import json,re,sys
from openpyxl.utils import get_column_letter as L
spec=json.load(open('spec.json'))
data=spec['data']
def excel():
 a=win.DispatchEx('Excel.Application')
 a.Visible=False;a.DisplayAlerts=False;a.EnableEvents=False;a.ScreenUpdating=False;a.AskToUpdateLinks=False
 return a
def populate(a):
 w=a.Workbooks.Open(str(Path('shell.xlsx').resolve()))
 a.Calculation=-4135
 for n,d in data.items():
  last=max(int(re.search(r'\d+',z)[0]) for z in d)
  s=w.Sheets(n)
  s.Range(f'A4:AF{last}').Formula=tuple(tuple(d.get(L(j)+str(i)) for j in range(1,33)) for i in range(4,last+1))
 a.CalculateFullRebuild()
 for n in data:
  s=w.Sheets(n)
  if s.Evaluate('SUMPRODUCT(--ISERROR(A1:AF172))')!=0:print(n,s.Range('A1:AF172').SpecialCells(-4123,16).Address[:150])
 print(w.Sheets('Checks').Range('A25:D25').Value,w.Sheets('Risk').Range('A8:H8').Value)
 w.SaveAs(str(Path('raw.xlsx').resolve()),51)
 return w
if __name__=='__main__' and 'raw' in sys.argv:
 a=excel()
 try:populate(a)
 finally:a.Quit()
def color(x):return int.from_bytes(bytes.fromhex(x),'little')
navy='102C47';white='FFFFFF';teal='00776E';blue='17558E';ice='E5F1FB';mint='D9F4EB';sand='FFF1C9';gray='F2F6FA';slate='465E77'
num='#,##0.0;[Red](#,##0.0);"-"';pct='0.0%;[Red](0.0%);"-"'
def style(r,bg,fg=navy,bold=True,size=10):
 r.Interior.Color=color(bg);ft=r.Font;ft.Color=color(fg);ft.Bold=bold;ft.Size=size
def chart(s,box,title,labels,series,typ=51):
 b=s.Range(box);o=s.ChartObjects().Add(b.Left+2,b.Top+2,b.Width-4,b.Height-4);ch=o.Chart
 ch.ChartType=typ
 while ch.SeriesCollection().Count:ch.SeriesCollection(1).Delete()
 for name,ref,clr in series:
  z=ch.SeriesCollection().NewSeries();z.Name=name;z.XValues=labels;z.Values=ref
  if typ==4:z.Format.Line.ForeColor.RGB=color(clr);z.Format.Line.Weight=2.5
  else:z.Format.Fill.ForeColor.RGB=color(clr);z.Format.Line.Visible=0
 ch.HasTitle=True;ch.ChartTitle.Text=title;ch.ChartTitle.Font.Size=12;ch.ChartTitle.Font.Color=color(navy)
 ch.HasLegend=True;ch.Legend.Position=-4107;ch.Legend.Font.Size=9
 ch.Axes(1).TickLabelPosition=-4134;ch.Axes(1).TickLabels.Font.Size=9
 ch.Axes(2).TickLabels.NumberFormat='#,##0';ch.Axes(2).MajorGridlines.Format.Line.ForeColor.RGB=color('DEEBF5')
 ch.ChartArea.Format.Line.Visible=0
def finish(a,w):
 w.BuiltinDocumentProperties('Author').Value='VietNova FP&A'
 a.PrintCommunication=False
 for i,n in enumerate(data,1):
  print(n,flush=True)
  s=w.Sheets(n);R=s.Range;s.Activate();win=a.ActiveWindow;win.DisplayGridlines=False
  st=n in 'Income Revenue Opex Cost Funding Assets Capital Balance CashFlow Checks Review'.split()
  end=dict(Board='H',Drivers='I',Treasury='P',Risk='H',Basis='M',Events='O').get(n,'AF')
  last=dict(Board=41,Drivers=38,Treasury=37,Risk=36,Basis=40,Events=172).get(n,max(int(re.search(r'\d+',z)[0]) for z in data[n])+2)
  accent=dict(Income='BE245D',Balance='007D89',CashFlow='107344',Risk='663F8F',Review='2656A1',Funding='24557C',Treasury='007569',Checks='24557C',Board=teal,Drivers='915313').get(n,blue)
  s.Tab.Color=color(accent)
  def row(r):return R(f'A{r}:{end}{r}')
  def band(region,txt,bg=gray,fg=slate,size=10):
   g=R(region);g.Merge();g.Value='  '+txt;style(g,bg,fg,True,size);g.HorizontalAlignment=-4131
  page=R('A1:'+end+str(last))
  page.ColumnWidth=13.8 if st else dict(Board=17,Drivers=16,Risk=17,Treasury=13,Events=14).get(n,15)
  page.RowHeight=20 if not st else 22;page.VerticalAlignment=-4108
  page.Font.Name='Calibri';page.NumberFormat=num
  style(page,white,navy,False,10 if not st else 11)
  R('A:A').ColumnWidth=34 if n!='Events' else 19
  if st:
   R('B:D').ColumnWidth=16
   R('B5:D'+str(last-2)).Interior.Color=color(gray);R('I5:N'+str(last-2)).Interior.Color=color('EFF8F8')
  row(1).RowHeight=36;row(2).RowHeight=24;row(3).RowHeight=6;row(4).RowHeight=25
  top='H' if st else end
  band('A1:'+top+'1',f'VIETNOVA    /    {i:02}     {spec["titles"][i-1].upper()}',accent if st else navy,white,17)
  if st:
   band('I1:T1','2026    /    JAN – JUN   ACTUAL      +      JUL – DEC   FORECAST',navy,white,13)
   band('U1:AF1','2027    /    FULL YEAR FORECAST',navy,white,13)
   band('I2:T2','A   Simulated close      •      F   Forecast      •      E   Full-year estimate',gray,slate,11)
   band('U2:AF2','Blue ratios    /    Expenses in parentheses    /    VND million unless noted',gray,slate,11)
  s.Hyperlinks.Add(R('A2'),'',('Drivers' if i==1 else 'Board')+'!A1','','   OPEN ASSUMPTIONS   →' if i==1 else '   ←   EXECUTIVE REVIEW')
  style(R('A2'),teal,white)
  line=dict(Board='FY27   /   Monthly trends below each KPI     •     H1 2026 simulated actuals     /     VND million',Drivers='Select B4   /   Edit CUSTOM in column E    •    Minimum and maximum apply to the active case',Basis='Source    /    final_v1     •     FY25 simulated ledger     /     VND million unless units or FTE',Treasury='Direct cash     /     01 Jul – 29 Sep 2026    +    30 Sep stub     •     Q3 tie in P24',Risk='Frozen reference cases vs live selection     /     FY27     •     VND million',Events='Two receipts and two supplier payments per month    /    Sweep after each settlement').get(n,'FY25 normalized   /   H1 26 simulated close    •    Change scenario in Drivers!B4')
  band('B2:'+top+'2',line)
  style(row(4),navy,white,True,11)
  if st:
   style(R('B4:D4'),accent,white,True,11);style(R('I4:N4'),'356582',white,True,11)
   for r in range(5,last-1):
    t=data[n].get('A'+str(r),'')
    if re.match(r'^0\d ',t):
     style(row(r),'DCE8F2',navy,True,11);row(r).RowHeight=23
   if n=='Income':
    for g in ['A7:AF7','A11:AF15','A18:AF19','A23:AF23','A25:AF25']:style(R(g),'FDF0E6',navy,False,11)
   for r in dict(Income=[8,16,20,24,26],Revenue=[11,18,24],Opex=[9,15,16],Cost=[11,16],Capital=[9,14,19,21,26],Assets=[10,14],Funding=[9,14,19,21,24],Balance=[9,11,16,20,21,22],CashFlow=[12,16,23,27,34,36],Review=[8,14,20],Checks=[19,21,22,23])[n]:
    g=row(r);style(g,mint if n!='Income' else 'FAE1EB',navy,True,11);g.Borders(8).Color=color(accent);g.RowHeight=25
   for r in dict(Income=[9,17,21,27],Revenue=[25],Cost=[18],Opex=[17],Review=[18,19,20,21,22,24,25]).get(n,[]):
    g=row(r);g.NumberFormat=pct;style(g,ice,blue,True,10)
   if n=='Checks':style(R('A25:D25'),navy,white)
   band(f'A{last}:H{last}','VIETNOVA    /    FMCG      •      Management reporting      /      Planning model   01',navy,white)
   if n=='Review':band(f'I{last}:T{last}','Variance = actual or latest estimate less frozen comparison. Margins are absolute spreads.')
  if n=='Board':
   R('C4').Value='INTEGRITY';R('G4').Value='LIQUIDITY';band('E4:F4','VND MILLION',navy,white)
   for j,(q,k) in enumerate([('Income',6),('Income',16),('CashFlow',12),('Balance',6)]):
    left=L(1+j*2);right=L(2+j*2);clr=[blue,teal,'704692','11547A'][j]
    for r in [5,6,7]:
     g=R(f'{left}{r}:{right}{r}');g.Merge();g.HorizontalAlignment=-4108
     style(g,clr if r==5 else [ice,mint,'F0EAF6','E0F2F8'][j],white if r==5 else clr,True,21 if r==6 else 10)
    sp=R(left+'7').SparklineGroups.Add(1,f"'{q}'!U{k}:AF{k}");sp.SeriesColor.Color=color(clr);sp.LineWeight=2
   row(6).RowHeight=36;row(7).RowHeight=32;row(8).RowHeight=7
   for r in [10,23]:style(row(r),navy,white)
   for r in [12,14]:row(r).NumberFormat=pct;style(row(r),ice,blue)
   for r in [13,18,21]:style(row(r),mint)
   for j,k in enumerate(['Income','Balance','CashFlow','Treasury','Risk','Review','Checks','Revenue']):
    s.Hyperlinks.Add(R(L(j+1)+'9'),'',k+'!A1','',k)
   style(row(9),teal,white);row(9).HorizontalAlignment=-4108
   chart(s,'A27:D39','Cash movements   /   H1 vs H2',R('B23:C23'),[(t,R(f'B{r}:C{r}'),cl) for t,r,cl in zip(['Operating','Investing','Financing'],[24,25,26],[navy,'D49632','297ABA'])])
   chart(s,'E27:H39','Cash movements   /   FY26 vs FY27',R('D23:E23'),[(t,R(f'D{r}:E{r}'),cl) for t,r,cl in zip(['Operating','Investing','Financing'],[24,25,26],[navy,'D49632','297ABA'])])
   band('F22:H22','Annual earnings   /   2025 → 2027',ice)
   band('A40:H40','Read first    /    A = simulated actuals     •     E = estimate     •     F = forecast     •     FY25 is normalized',navy,white)
   band('A41:H41','PASS checks accounting integrity. GAP flags an uncovered cash need, even when the statements balance.')
  elif n=='Drivers':
   style(row(6),navy,white);style(R('F7:F33'),mint);style(R('G7:I33'),gray,slate)
   for addr in ['B7:I18','B23:I25','B29:I29']:R(addr).NumberFormat=pct
   for addr in ['B4','E7:E33']:
    g=R(addr);style(g,sand,'134BC0');g.Locked=False
   R('B4').Validation.Add(3,1,1,'BASE,UPSIDE,DOWNSIDE,CUSTOM')
   R('E7:E33').Validation.Add(2,1,1,'=$H7','=$I7')
   style(R('A35:B35'),navy,white)
   band('A37:I37','Rates are year-on-year. Mix shifts percentage points from wholesale to marketplace at constant total units.')
   band('A38:I38','Debt rates use opening balances. Cash floor and facility limit apply after each event. Tax is a simplified monthly proxy.')
  elif n=='Treasury':
   R('B5:P6').NumberFormat='dd mmm'
   for r in [7,13,19]:style(row(r),ice)
   for r in [12,18,22,23]:style(row(r),mint)
   chart(s,'A25:P37','Weekly cash position    /    Jul – Sep 2026',R('B4:N4'),[('Closing balance',R('B22:N22'),teal),('Uncovered gap',R('B23:N23'),'C94B42')],4)
  elif n=='Risk':
   style(row(8),mint);band('A10:H10','FY27 EBITDA   /   Price vs materials    •    relative shocks at fixed volumes',navy,white)
   style(row(11),ice);R('B11:H11').NumberFormat=pct;R('A12:A18').NumberFormat=pct;style(R('A12:A18'),ice)
   scale=R('B12:H18').FormatConditions.AddColorScale(3)
   for j,col in enumerate(['FFD4CD','FFF1C9','80D9BC'],1):scale.ColorScaleCriteria(j).FormatColor.Color=color(col)
   R('E15').BorderAround(1,3);style(row(21),mint);R('B21:D21').NumberFormat=pct
   chart(s,'A23:H36','FY27 earnings   /   benchmark and live case',R('A5:A8'),[('EBITDA',R('C5:C8'),teal),('Net profit',R('D5:D8'),blue)])
  elif n=='Basis':
   style(row(27),navy,white)
   for r in [5,10,15,20,28]:style(row(r),ice)
   band('A39:M39','FY25 cash and PP&E are planning anchors. Opening equity is derived once. Headcount includes all cost centres.')
   band('A40:M40','Source detail and normalization policy are documented in the project README. All values are simulated.')
  elif n=='Events':
   R('A5:A172').NumberFormat='dd mmm yyyy';style(R('M5:N172'),mint);style(R('O5:O172'),'FDF0E6')
  if n in ['Checks','Board','Drivers']:
   for word in ['FAIL','GAP','INVALID','ERROR']:
    rule=page.FormatConditions.Add(1,3,'="'+word+'"');rule.Interior.Color=color('FFDAD2');rule.Font.Color=color('AC2220')
  if st:
   start=last+2
   if n=='Balance':
    for j,(col,t,rows) in enumerate([(1,'Balance sheet',[6,7,8,9,10,11,13,14,15,16,18,19,20,21,22]),(10,'Cash flow',[6,7,8,9,10,11,12,14,15,16,23,25,26,27,35])]):
     q=['Balance','CashFlow'][j];cl=[accent,'107344'][j]
     band(f'{L(col)}{start}:{L(col+7)}{start}',t.upper()+'     /     VND MILLION',cl,white,15)
     for k,r in enumerate([4]+rows,start+1):
      g=R(f'{L(col)}{k}:{L(col+3)}{k}');g.Merge();g.Value=data[q]['A'+str(r)]
      R(f'{L(col+4)}{k}:{L(col+7)}{k}').Formula=(tuple('='+q+'!'+z+str(r) for z in 'EFCD'),)
      style(R(f'{L(col)}{k}:{L(col+7)}{k}'),navy if r==4 else mint if r in ([9,11,16,20,21] if j==0 else [12,16,23,27]) else gray if k%2 else white,white if r==4 else navy,True,12)
    R(f'A{start}:Q{start+16}').RowHeight=30
    R(f'A{start+2}:Q{start+16}').NumberFormat=num
    chart(s,f'S{start}:AF{start+16}','Operating, investing and financing   /   FY26 vs FY27',w.Sheets('Board').Range('D23:E23'),[(t,w.Sheets('Board').Range(f'D{r}:E{r}'),cl) for t,r,cl in zip(['Operating','Investing','Financing'],[24,25,26],[navy,'D49632','297ABA'])])
    last=start+16
   elif n!='Checks':
    pairs={'Revenue':[(13,14,15),(21,22,23)],'Opex':[(6,7,8),(13,14)],'Income':[(6,8),(16,20,26)],'Cost':[(13,14,15),(17,)],'Capital':[(9,14,19),(23,24,25)],'Funding':[(9,14),(12,13)],'Assets':[(7,9),(10,)],'CashFlow':[(12,16,23),(27,36)],'Review':[(6,7,8),(12,13,14)]}
    for j,rs in enumerate(pairs[n]):
     box=f'A{start}:O{start+14}' if j==0 else f'Q{start}:AF{start+14}'
     chart(s,box,('Monthly profile' if j==0 else 'Trend detail')+'   /   Jan 26 – Dec 27',R('I4:AF4'),[(data[n]['A'+str(r)],R(f'I{r}:AF{r}'),cl) for r,cl in zip(rs,[navy,teal,'D4912B'])],4)
     ch=s.ChartObjects(j+1).Chart;ch.ChartTitle.Font.Size=17;ch.Legend.Font.Size=13;ch.Axes(1).TickLabels.Font.Size=12;ch.Axes(2).TickLabels.Font.Size=12
    last=start+14
   page=R('A1:'+end+str(last))
  if n=='Board':
   R('H4').Formula='=IF(MAX(Checks!C21:D21)>0.0001,"GAP","OK")'
   R('B17:H17').NumberFormat='[>=0.05]#,##0.0;[Red][<=-0.05](#,##0.0);"-"'
  if n in ['Treasury','Checks','Balance','CashFlow']:
   for addr in dict(Treasury=['P24'],Checks=['B6:AF19','B25'],Balance=['B22:AF22','E43:H43','N43:Q43'],CashFlow=['B35:AF35'])[n]:
    R(addr).NumberFormat='[>=0.0001]#,##0.0000;[Red][<=-0.0001](#,##0.0000);"-"'
  win.Zoom=80 if st else 85;win.SplitRow=4;win.SplitColumn=4 if st else 1;win.FreezePanes=True
  p=s.PageSetup;p.PrintArea=page.Address;p.Orientation=2;p.PaperSize=8;p.Zoom=False;p.FitToPagesWide=1;p.FitToPagesTall=4 if n=='Events' else 1
  p.LeftMargin=18;p.RightMargin=18;p.TopMargin=24;p.BottomMargin=31;p.CenterHorizontally=True;p.CenterVertically=st;p.PrintTitleRows='$1:$4';p.LeftFooter='V I E T N O V A     /     FP&&A      •      SIMULATION';p.RightFooter='&A      /      &P'
  if n=='Drivers':s.Protect()
 a.PrintCommunication=True
 w.Sheets('Board').Activate();a.Calculation=-4105;a.CalculateFullRebuild()
 w.SaveAs(str(Path('VietNova.xlsx').resolve()),51)
 w.ExportAsFixedFormat(0,str(Path('VietNova.pdf').resolve()))
if __name__=='__main__' and 'raw' not in sys.argv:
 a=excel()
 try:finish(a,a.Workbooks.Open(str(Path('raw.xlsx').resolve())))
 finally:a.Quit()
import zipfile,fitz
def sanitize():
 with zipfile.ZipFile('VietNova.xlsx') as src,zipfile.ZipFile('clean.xlsx','w',zipfile.ZIP_DEFLATED) as out:
  for item in src.namelist():
   b=src.read(item)
   if item=='docProps/core.xml':b=re.sub(b'<cp:lastModifiedBy>.*?</cp:lastModifiedBy>',b'<cp:lastModifiedBy>VietNova</cp:lastModifiedBy>',b)
   assert b'sangk' not in b and b'file:///' not in b,item
   out.writestr(item,b)
 Path('clean.xlsx').replace('VietNova.xlsx')
 d=fitz.open('VietNova.pdf')
 assert len(d)>=17 and not any('##' in p.get_text() for p in d)
 for i,n in [(0,'Board'),(9,'Balance')]:d[i].get_pixmap(matrix=fitz.Matrix(1.7,1.7)).save(n+'.png')
if __name__=='__main__' and 'raw' not in sys.argv:sanitize()

