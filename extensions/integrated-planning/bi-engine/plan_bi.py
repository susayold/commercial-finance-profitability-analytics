from pathlib import Path
import json,sys,hashlib,shutil,re,math
inp=json.load(open('snap.json'))
data=inp['snapshots']
root=Path('PowerBI')
src=Path(sys.argv[1] if len(sys.argv)>1 else 'publish-v/extensions/commercial-review/PowerBI')
db=root/'Finance.SemanticModel/definition';rr=root/'Finance.Report/definition'
(db/'tables').mkdir(parents=True,exist_ok=True);rr.mkdir(parents=True,exist_ok=True)
for p in ['Finance.pbip','Finance.Report/definition.pbir','Finance.Report/definition/version.json','Finance.Report/definition/report.json','Finance.SemanticModel/definition.pbism']:
 shutil.copyfile(src/p,root/p)
(db/'database.tmdl').write_text('database 501a9475-c940-4dd5-81af-1965de9ac809\n\tcompatibilityLevel: 1600\n\tcompatibilityMode: powerBI\n')
tables={}
refs={}
spec={}
def add(sheet,lines):
 for t in lines.split('|'):
  r,name,*agg=t.split(':');spec[name]=(sheet,int(r),agg[0] if agg else 'sum')
add('Revenue','6:GT units|7:MT units|8:MP units|9:D2C units|10:WH units|11:Units sold|13:General trade|14:Modern trade|15:Marketplace|16:Direct|17:Wholesale|20:Prior year|21:Volume effect|22:Mix effect|23:Price effect|26:Net ASP:asp')
add('Cost','13:Materials|14:Labour|15:Overhead|16:COGS|17:Unit cost:uc')
add('Opex','6:Channel fees|7:Trade spend|8:Fulfilment|9:Selling costs|11:Headcount:avg|12:Pay per FTE:pay|13:Payroll|14:Other SG&A|15:SG&A|16:OpEx')
add('Income','6:Sales|8:Gross profit|9:Gross margin:gm|16:EBITDA|17:EBITDA margin:em|19:Disposal gain|20:EBIT|21:EBIT margin:om|24:EBT|25:Tax expense|26:Net income|27:Net margin:nm')
add('Capital','8:Receipts|9:Receivables:end|12:Purchases|14:Inventory:end|18:Supplier cash|19:Payables:end|21:Working capital:end|22:NWC change|23:DSO:dso|24:DIO:dio|25:DPO:dpo|26:CCC:ccc')
add('Assets','6:Opening PPE:first|7:Capex|8:Retired NBV|9:Depreciation|10:Net PPE:end|12:Disposal cash')
add('Funding','7:Term draws|8:Principal|9:Term debt:end|12:RCF draws|13:RCF sweep|14:Revolver:end|15:Headroom:end|17:Term interest|18:RCF interest|19:Interest|20:Dividend|22:Gross debt:end|23:Cash floor:end|24:Peak gap:max')
add('Balance','6:Cash:end|9:Current assets:end|11:Assets:end|16:Liabilities:end|18:Capital base:end|19:Retained:end|20:Equity:end|21:Funding total:end|22:BS delta:abs|23:Net debt:end')
add('CashFlow','12:CFO|16:CFI|23:CFF|25:Opening cash:first|26:Net flow|27:Cash close:end|31:Cash expenses|34:Direct CFO|35:CFO delta:abs|36:Free cash')
add('Review','6:Sales budget|7:Sales prior|9:Sales vs plan|10:Sales revision|12:EBITDA budget|13:EBITDA prior|15:EBITDA vs plan|16:EBITDA revision')
add('Checks','7:Cash error:abs|9:Equity error:abs|10:PPE error:abs|11:Debt error:abs|12:PVM error:abs|13:NWC error:abs|14:Event error:abs|15:RCF error:abs|16:Limit error:abs|17:Sign error:abs|18:Input error:abs|19:Max residual:max')
for r,name in [(7,'Volume growth'),(8,'Price growth'),(9,'Mix transfer'),(10,'Material inflation'),(11,'Labour inflation'),(12,'Overhead inflation'),(13,'FTE growth'),(14,'Pay increase'),(15,'SG&A inflation'),(24,'Term rate'),(25,'RCF rate')]:
 spec[name]=('Drivers',r,'rate')
week={}
for s in '8:Week receipts|9:Week suppliers|10:Week OpEx|11:Week tax and interest|12:Week CFO|14:Week CFI|15:Week term net|16:Week draws|17:Week sweep|18:Week CFF|20:Week opening:first|21:Week flow|22:Week cash:end|23:Week gap:max'.split('|'):
 r,n,*agg=s.split(':');week[n]=('Treasury',int(r),agg[0] if agg else 'sum')
measures={}
def table(name,cols,rows,ms):
 tables[name]=(cols,rows)
 txt='table '+name+'\n'
 for k,(expr,fmt) in ms.items():
  assert k not in measures,k
  measures[k]=name
  txt+=f"\n\tmeasure '{k}' = {expr}\n\t\tformatString: {fmt}\n"
 for c,kind in cols:
  txt+=f'\n\tcolumn {c}\n\t\tdataType: {kind}\n\t\tsummarizeBy: none\n\t\tsourceColumn: {c}\n'
 def lit(x):
  if type(x)==str:return json.dumps(x,ensure_ascii=False)
  assert math.isfinite(x)
  return format(x,'.15f').rstrip('0').rstrip('.') if x else '0'
 types=', '.join(c+' = '+('number' if k=='double' else 'text') for c,k in cols)
 vals=',\n\t\t\t\t\t'.join('{'+', '.join(map(lit,row))+'}' for row in rows)
 txt+='\n\tpartition '+name+' = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\t#table(type table ['+types+'], {\n\t\t\t\t\t'+vals+'\n\t\t\t\t})\n'
 (db/'tables'/(name+'.tmdl')).write_text(txt,encoding='utf8')
num='#,##0.0;(#,##0.0);0.0';pct='0.0%;(0.0%);0.0%';err='0.0000'
table('Selection',[('Scenario','string')],[[c] for c in data],{'Active case':('SELECTEDVALUE(\'Selection\'[Scenario], "BASE")','General')})
def metrics(tab,source):
 rows=[];ms={};axis='Period' if tab=='Plan' else 'Week'
 for case,d in data.items():
  for i in range(24 if tab=='Plan' else 14):
   key=f'{2026+i//12}-{i%12+1:02}' if tab=='Plan' else (f'W{i+1:02}' if i<13 else 'X30 Sep')
   row=[case,key]
   if tab=='Plan':row+=[key[:4],'Actual' if i<6 else 'Forecast']
   for name,(s,r,agg) in source.items():
    j=(6 if i<6 else 5) if s=='Drivers' else i+(8 if tab=='Plan' else 1)
    row.append(d[s][r-1][j])
   rows.append(row)
 cols=[('CaseKey','string'),(axis,'string')]+([('Fiscal','string'),('Stage','string')] if tab=='Plan' else [])
 for i,(name,(s,r,agg)) in enumerate(source.items()):
  col='V'+str(i+1).zfill(3)
  cols.append((col,'double'))
  refs[name]=(tab,s,r,agg,col)
  v=f"'{tab}'[{col}]";p=f"'{tab}'[{axis}]"
  expr={'avg':f'AVERAGE({v})','rate':f'AVERAGE({v})','sum':f'SUM({v})','max':f'MAX({v})','abs':f"MAXX('{tab}',ABS({v}))",'end':f"MAXX(TOPN(1,'{tab}',{p},DESC),{v})",'first':f"MAXX(TOPN(1,'{tab}',{p},ASC),{v})"}.get(agg)
  if expr:expr=f"VAR pick = [Active case] RETURN CALCULATE({expr}, '{tab}'[CaseKey] = pick)"
  else:
   expr=dict(asp='DIVIDE([Sales]*1000000,[Units sold])',uc='DIVIDE([COGS]*1000000,[Units sold])',pay='DIVIDE([Payroll],[Headcount]*DISTINCTCOUNT(\'Plan\'[Period]))',ccc='[DSO]+[DIO]-[DPO]').get(agg)
   if agg in ['dso','dio','dpo']:
    bal,flow={'dso':('Receivables','Sales'),'dio':('Inventory','COGS'),'dpo':('Payables','Purchases')}[agg]
    expr=f"DIVIDE([{bal}],[{flow}],0)*30*DISTINCTCOUNT('Plan'[Period])"
   if agg in ['gm','em','om','nm']:expr='DIVIDE(['+dict(gm='Gross profit',em='EBITDA',om='EBIT',nm='Net income')[agg]+'],[Sales])'
  assert expr,name
  ms[name]=(expr,pct if agg in ['gm','em','om','nm','rate'] else err if agg=='abs' or name=='Max residual' else num)
 if tab=='Plan':
  ms['Failed months']=("VAR pick = [Active case] RETURN COALESCE(CALCULATE(COUNTROWS('Plan'),'Plan'[CaseKey]=pick,'Plan'["+refs['Max residual'][4]+"]>=0.0001),0)",'0')
  ms['Liquidity months']=("VAR pick = [Active case] RETURN COALESCE(CALCULATE(COUNTROWS('Plan'),'Plan'[CaseKey]=pick,'Plan'["+refs['Peak gap'][4]+"]>0.0001),0)",'0')
 table(tab,cols,rows,ms)
metrics('Plan',spec);metrics('Weekly',week)
rows=[]
for case,d in data.items():
 for r in range(6,33):
  t=d['Drivers'][r]
  rows.append([case,f'{r-5:02}  '+t[0],t[6],t[5]])
table('Inputs',[('CaseKey','string'),('Driver','string'),('FixedValue','double'),('LiveValue','double')],rows,{n:(f"VAR pick = [Active case] RETURN CALCULATE(MAX('Inputs'[{c}]),'Inputs'[CaseKey]=pick)",'0.0000') for n,c in [('H1 fixed','FixedValue'),('Forecast input','LiveValue')]})
risk=['Case sales','Case EBITDA','Case profit','Case CFO','Case cash','Case RCF','Case gap']
table('Outlook',[('Version','string')]+[('R'+str(i),'double') for i in range(7)],[[c,*d['Risk'][7][1:8]] for c,d in data.items()],{n:(f"VAR pick = [Active case] RETURN IF(ISINSCOPE('Outlook'[Version]), MAX('Outlook'[R{i}]), CALCULATE(MAX('Outlook'[R{i}]),'Outlook'[Version]=pick))",num) for i,n in enumerate(risk)})
shocks=['Raw '+str(v)+'%' for v in range(-9,10,3)]
table('Stress',[('CaseKey','string'),('PriceShock','string')]+[('S'+str(i),'double') for i in range(7)],[[c,f'{j+1}   {(j-3)*2:+}%',*[d['Risk'][r][j+1] for r in range(11,18)]] for c,d in data.items() for j in range(7)],{n:(f"VAR pick = [Active case] RETURN CALCULATE(MAX('Stress'[S{i}]),'Stress'[CaseKey]=pick)",num) for i,n in enumerate(shocks)})
(db/'model.tmdl').write_text('model Model\n\tculture: en-US\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tsourceQueryCulture: en-US\n\nannotation __PBI_TimeIntelligenceEnabled = 0\n\n'+'\n'.join('ref table '+k for k in tables)+'\n')
json.dump(dict(refs=refs,measures=measures,tables=tables,sha=inp['sha256']),open('biqa.json','w'))
print(len(measures),len(spec))
def put(p,sc,ver,**o):
 p.parent.mkdir(exist_ok=True,parents=True)
 p.write_text(json.dumps({'$schema':'https://developer.microsoft.com/json-schemas/fabric/'+sc+'/'+ver+'/schema.json',**o},ensure_ascii=False,indent=2),encoding='utf8')
pth='item/report/definition/'
navy='#102C47';ink='#183650';teal='#00776E';white='#FFFFFF';fog='#EFF4F8';ice='#E4F0FA';mint='#DEF4ED'
def lit(v):return {'expr':{'Literal':{'Value':v}}}
def color(c):return {'solid':{'color':lit("'"+c+"'")}}
def obj(**p):return [{'properties':p}]
def cont(bg):return {'background':obj(show=lit('true'),color=color(bg),transparency=lit('0D')),'title':obj(show=lit('false'))}
def visual(x,y,w,h,typ,qs=None,objects=None,bg=white,sort=None):
 global ix
 ix+=1;key=hashlib.sha1((pid+str(ix)).encode()).hexdigest()[:20]
 v={'visualType':typ,'visualContainerObjects':cont(bg)}
 if qs:
  v['query']={'queryState':{k:{'projections':[field(m) for m in args]} for k,args in qs.items()}}
  if sort:v['query']['sortDefinition']={'sort':[{'field':field(sort)['field'],'direction':'Ascending'}]}
 if objects:v['objects']=objects
 put(page/'visuals'/key/'visual.json',pth+'visualContainer','2.9.0',name=key,position={'x':x,'y':y,'width':w,'height':h,'z':ix,'tabOrder':ix},visual=v)
def field(k):
 if '.' in k:tab,n=k.split('.');typ='Column'
 else:tab=measures[k];n=k;typ='Measure'
 return {'field':{typ:{'Expression':{'SourceRef':{'Entity':tab}},'Property':n}},'queryRef':tab+'.'+n,'nativeQueryRef':n,'active':True}
def box(x,y,w,h,st,sz,bg,col):
 visual(x,y,w,h,'textbox',objects={'general':obj(paragraphs=[{'textRuns':[{'value':'  '+st,'textStyle':{'fontFamily':'Segoe UI Semibold','fontSize':str(sz)+'px','color':col}}],'horizontalTextAlignment':'left'}])},bg=bg)
hide=obj(show=lit('false'))
def card(x,y,w,h,m,cl,sz=18):
 visual(x,y,w,h,'card',{'Values':[m]},dict(categoryLabels=hide,labels=obj(color=color(cl),fontSize=lit(str(sz)+'D'),labelDisplayUnits=lit('1D'))))
def slicer(x,m,w):
 visual(x,13,w,70,'slicer',{'Values':[m]},dict(data=obj(mode=lit("'Dropdown'")),selection=obj(singleSelect=lit('true'),strictSingleSelect=lit('false'))),fog)
def plot(x,y,w,h,axis,seq,kind='lineChart',small=False,cl=teal):
 props={'legend':hide if len(seq)==1 else obj(show=lit('true'),position=lit("'Top'")),'labels':hide}
 if small:props.update(categoryAxis=hide,valueAxis=hide,dataPoint=obj(defaultColor=color(cl)))
 if kind=='tableEx':visual(x,y,w,h,kind,{'Values':[axis]+seq},sort=axis);return
 visual(x,y,w,h,kind,{'Category':[axis],'Y':seq},props,sort=axis)
pages=[]
def build(title,desc,kpis,panels,accent=teal,axis='Plan.Period'):
 global page,pid,ix
 i=len(pages)+1;pid=hashlib.sha1(('VietNova'+str(i)).encode()).hexdigest()[:20];pages.append(pid);page=rr/'pages'/pid;ix=0
 put(page/'page.json',pth+'page','1.3.0',name=pid,displayName=f'{i:02}  {title}',displayOption='FitToPage',height=900,width=1440,objects={'background':obj(color=color(fog),transparency=lit('0D'))})
 box(16,10,865,49,f'VIETNOVA     /     {i:02}      {title.upper()}',23,navy,white)
 box(16,59,865,33,desc,13,accent,white)
 slicer(892,'Selection.Scenario',206)
 if axis=='Plan.Period':slicer(1106,'Plan.Fiscal',150)
 else:box(1106,15,150,65,'Q3  2026' if i==12 else 'FY  2027',16,ice,ink)
 box(1264,10,160,29,'ACTIVE CASE',12,navy,white);card(1264,39,160,53,'Active case',ink,14)
 for j,m in enumerate(kpis.split('|')):
  x=16+354*j;cl=[accent,'#1E6397','#714F90','#126C72'][j]
  box(x,103,346,33,m,15,cl,white)
  card(x,136,180,74,m,cl,17)
  plot(x+180,136,166,74,axis,[m],'clusteredColumnChart' if i==13 else 'lineChart',True,cl)
 for j,panel in enumerate(panels):
  t,seq,*opts=panel;key=opts[0] if opts else axis;kind=opts[1] if len(opts)>1 else 'lineChart'
  x=16+710*(j%2);y=221+311*(j//2)
  box(x,y,698,35,t,15,mint if j%2==0 else ice,ink)
  plot(x,y+35,698,267,key,seq.split('|'),kind)
 footer='Triệu VND   •   Mô phỏng   /   '+('13 tuần + 30/09   •   KPI gồm ngày lẻ' if i==12 else 'KPI theo từng kịch bản   •   Bộ chọn áp dụng cho KPI và độ nhạy' if i==13 else 'Không lọc năm = 24 tháng   •   H1 2026 cố định   •   FY27 dự báo')+'   /   Chọn một kịch bản trên từng trang, mặc định BASE.'
 box(16,845,1408,39,footer,14,navy,white)
P='Plan.Period';B='clusteredColumnChart';T='tableEx'
build('Executive dashboard','Kết quả điều hành    /    Từ doanh thu tới tiền mặt','Sales|EBITDA|CFO|Cash',[
('Doanh thu và ngân sách','Sales|Sales budget'),('Biên lợi nhuận','Gross margin|EBITDA margin|Net margin'),('Dòng tiền theo hoạt động','CFO|CFI|CFF',P,B),('Tiền mặt và dư nợ','Cash|Gross debt|Cash floor')])
build('Assumptions','Giả định    /    Tỷ lệ trong bảng dạng thập phân, 0,05 tương ứng 5%','Volume growth|Price growth|Material inflation|RCF rate',[
('27 giả định   /   H1 2026 và kỳ dự báo','H1 fixed|Forecast input','Inputs.Driver',T),('Sản lượng, giá và cơ cấu','Volume growth|Price growth|Mix transfer'),('Chi phí sản xuất','Material inflation|Labour inflation|Overhead inflation'),('Nhân sự và chi phí quản lý','FTE growth|Pay increase|SG&A inflation')],'#915313')
build('Revenue forecast','Cầu nối tăng trưởng    /    Giá, sản lượng và cơ cấu giữa 5 kênh','Sales|Units sold|Net ASP|Price effect',[
('Doanh thu theo kênh','General trade|Modern trade|Marketplace|Direct|Wholesale'),('Tác động tới tăng trưởng','Price effect|Volume effect|Mix effect',P,B),('Số lượng theo kênh','GT units|MT units|MP units|D2C units|WH units'),('Doanh thu so với cùng kỳ','Sales|Prior year')])
build('Production cost','Giá vốn    /    Chi phí đơn vị và giá bán tính bằng đồng','COGS|Materials|Labour|Unit cost',[
('Cấu phần giá vốn','Materials|Labour|Overhead',P,'columnChart'),('VND trên mỗi sản phẩm','Net ASP|Unit cost'),('Chi phí sản xuất và lợi nhuận gộp','COGS|Gross profit'),('Chi tiết chi phí','Materials|Labour|Overhead|COGS',P,T)])
build('Operating expenses','Chi phí bán hàng, nhân sự và quản lý    /    Headcount bình quân kỳ','OpEx|Selling costs|Payroll|Headcount',[
('Chi phí thương mại','Channel fees|Trade spend|Fulfilment',P,B),('Chi phí nhân sự và quản lý','Payroll|Other SG&A'),('Chi phí bình quân nhân viên mỗi tháng','Pay per FTE'),('Tổng hợp chi phí','Headcount|Payroll|SG&A|OpEx',P,T)])
build('Profit and loss','Kết quả kinh doanh    /    Chi phí thuế thể hiện theo dấu trên P&L','Gross profit|EBITDA|EBIT|Net income',[
('Lợi nhuận hoạt động','Gross profit|EBITDA|EBIT'),('Biên lợi nhuận','Gross margin|EBITDA margin|EBIT margin|Net margin'),('Từ EBIT đến lợi nhuận sau thuế','EBIT|Interest|EBT|Tax expense|Net income',P,T),('Doanh thu và chi phí','Sales|COGS|OpEx|Depreciation',P,T)],'#B32259')
build('Working capital','Chu kỳ tiền mặt    /    Số ngày tính trên cơ sở tháng 30 ngày','Receivables|Inventory|Payables|CCC',[
('Số dư vốn lưu động','Receivables|Inventory|Payables'),('Chu kỳ chuyển đổi tiền mặt • ngày','DSO|DIO|DPO|CCC'),('Thu tiền và chi nhà cung cấp','Receipts|Supplier cash',P,B),('Biến động vốn lưu động','Working capital|NWC change|Purchases',P,T)])
build('Fixed assets','Tài sản cố định    /    Khấu hao tài sản mới từ tháng tiếp theo','Net PPE|Capex|Depreciation|Disposal cash',[
('Đầu tư và khấu hao','Capex|Depreciation',P,B),('Giá trị sổ sách','Opening PPE|Net PPE'),('Thanh lý tài sản','Retired NBV|Disposal cash|Disposal gain',P,B),('Biến động tài sản','Opening PPE|Capex|Retired NBV|Depreciation|Net PPE',P,T)])
build('Debt and liquidity','Hạn mức tín dụng    /    Thiếu hụt lớn nhất sau khi rút vốn','Gross debt|Revolver|Interest|Peak gap',[
('Cơ cấu dư nợ','Term debt|Revolver|Headroom'),('Vay và hoàn trả','Term draws|Principal|RCF draws|RCF sweep',P,B),('Chi phí lãi vay','Term interest|RCF interest'),('Theo dõi thanh khoản','Cash|Cash floor|Headroom|Peak gap',P,T)],'#24557C')
build('Balance sheet','Bảng cân đối kế toán    /    Số dư tại cuối kỳ đã chọn','Assets|Liabilities|Equity|Net debt',[
('Nguồn vốn','Liabilities|Equity',P,'columnChart'),('Tổng tài sản và tổng nguồn vốn','Assets|Funding total'),('Tài sản','Cash|Receivables|Inventory|Current assets|Net PPE',P,T),('Nợ phải trả và vốn chủ','Payables|Revolver|Term debt|Capital base|Retained',P,T)],'#007D89')
build('Cash flow','Lưu chuyển tiền tệ    /    Đối chiếu trực tiếp và gián tiếp','CFO|CFI|CFF|Cash close',[
('Ba hoạt động','CFO|CFI|CFF',P,B),('Tiền tự do sau đầu tư','CFO|Capex|Free cash'),('Đối chiếu dòng tiền kinh doanh','Receipts|Supplier cash|Direct CFO|CFO|CFO delta',P,T),('Cầu nối tiền mặt','Opening cash|Net flow|Cash close',P,T)],'#107344')
build('13-week liquidity','Ngân quỹ    /    W01–W13 từ 01/07 tới 29/09, X30 Sep là ngày cuối quý','Week receipts|Week CFO|Week cash|Week gap',[
('Thu và chi theo tuần','Week receipts|Week suppliers|Week OpEx','Weekly.Week',B),('Tiền cuối tuần và mức thiếu','Week cash|Week gap'),('Tài trợ ngắn hạn','Week draws|Week sweep|Week term net','Weekly.Week',B),('Cầu nối tiền tuần','Week opening|Week CFO|Week CFI|Week CFF|Week cash','Weekly.Week',T)],teal,'Weekly.Week')
build('Scenario analysis','So sánh FY27    /    KPI hiển thị kịch bản đang chọn, cột nhỏ so sánh bốn kịch bản','Case sales|Case EBITDA|Case cash|Case gap',[
('Lợi nhuận theo kịch bản','Case EBITDA|Case profit|Case CFO','Outlook.Version',B),('Thanh khoản theo kịch bản','Case cash|Case RCF|Case gap','Outlook.Version',B),('EBITDA   /   Giá bán và nguyên liệu','|'.join(shocks),'Stress.PriceShock',T),('Độ nhạy EBITDA theo giá bán','Raw -9%|Raw 0%|Raw 9%','Stress.PriceShock')],'#714F90','Outlook.Version')
build('Performance review','Thực hiện và ước tính    /    So với ngân sách và dự báo đã chốt','Sales vs plan|Sales revision|EBITDA vs plan|EBITDA revision',[
('Doanh thu','Sales|Sales budget|Sales prior'),('EBITDA','EBITDA|EBITDA budget|EBITDA prior'),('Chênh lệch ngân sách','Sales vs plan|EBITDA vs plan',P,B),('Thay đổi dự báo','Sales revision|EBITDA revision',P,B)],'#2656A1')
build('Model checks','Kiểm soát    /    Sai lệch tuyệt đối từ 0,0001 triệu đồng được tính là lỗi','Failed months|Max residual|Liquidity months|Peak gap',[
('Cân đối và dòng tiền','BS delta|Cash error|CFO delta|Equity error',P,T),('Tài sản, nợ và kinh doanh','PPE error|Debt error|PVM error|NWC error',P,T),('Đối chiếu lịch thanh toán','Event error|RCF error|Limit error|Sign error|Input error',P,T),('Cảnh báo thanh khoản tách khỏi lỗi mô hình','Cash|Cash floor|Peak gap')],'#255575')
put(rr/'pages'/'pages.json',pth+'pagesMetadata','1.0.0',pageOrder=pages,activePageName=pages[0])
print('pages',len(pages),'visuals',len(list(rr.rglob('visual.json'))))

