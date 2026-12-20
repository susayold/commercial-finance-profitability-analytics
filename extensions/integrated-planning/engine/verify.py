from nova import *
from finish import excel
from zipfile import ZipFile
from openpyxl import load_workbook
wb=load_workbook('VietNova.xlsx',data_only=True,read_only=True)
assert wb.sheetnames==names
for n in names:
 for line in wb[n]:
  for cell in line:assert cell.data_type!='e',(n,cell.coordinate)
wb.close()
with ZipFile('VietNova.xlsx') as z:
 assert z.read('xl/worksheets/sheet1.xml').count(b'<x14:sparklineGroup ')==4
 assert not any('externalLinks' in k or 'vbaProject' in k for k in z.namelist())
 print('charts',len([k for k in z.namelist() if k.startswith('xl/charts/chart')]))
a=excel()
rows=[]
try:
 w=a.Workbooks.Open(str(Path('VietNova.xlsx').resolve()),0,True)
 S=w.Sheets
 driver=S('Drivers')
 assert driver.ProtectContents and driver.Range('B4').Validation.Type==3 and not driver.Range('E7').Locked
 a.Calculation=-4135
 for label,case,over in [('BASE',1,{}),('UPSIDE',2,{}),('DOWNSIDE',3,{}),('CUSTOM',1,{0:.12,1:.024,2:.019,3:.073,12:53,15:210,16:.18,21:16000,24:300,25:200}),('COLLECTION_STRESS',1,{20:5000,21:12000,12:99,13:100}),('RECOVERY',1,{12:10,13:12,14:80,26:0,19:500}),('RESET',1,{})]:
  driver.Range('B4').Value='CUSTOM' if over else ('BASE' if label=='RESET' else label)
  driver.Range('E7:E33').Value=tuple((over.get(i,p[1]),) for i,p in enumerate(params))
  a.CalculateFullRebuild()
  for tab in names:
   S(tab).Activate()
   assert S(tab).CircularReference is None,tab
  for n in names:
   assert S(n).Evaluate('SUMPRODUCT(--ISERROR(A1:AF172))')==0,(n,label)
  assert S('Checks').Range('D25').Value=='PASS',label
  assert abs(S('Risk').Range('E15').Value-S('Income').Range('D16').Value)<.0001
  expected=oracle(case,over)
  err=[]
  for j,(n,r) in enumerate([('Income',6),('Income',16),('Income',26),('Balance',6),('Balance',14),('CashFlow',12),('Balance',10),('Balance',7),('Balance',8),('Balance',13),('Funding',24)]):
   cells=S(n).Range(f'I{r}:AF{r}').Value[0]
   for m,x in enumerate(cells):
    diff=abs(x-expected[m][j+18])
    assert diff<.00001,(label,n,r,m,x,expected[m][j+18])
    err.append(diff)
  assert S('Board').Range('H4').Value==('GAP' if max(j[28] for j in expected)>.0001 else 'OK')
  for r,ref in [(6,budget),(7,prior),(12,budget),(13,prior)]:
   assert all(abs(x-ref[i][18+int(r>=12)])<.00001 for i,x in enumerate(S('Review').Range(f'I{r}:AF{r}').Value[0]))
  for c in range(2,16):
   b,e=[t[0] for t in S('Treasury').Range(f'{L(c)}5:{L(c)}6').Value2]
   ev=S('Events').Range('A47:O67').Value2
   close=[t[13] for t in ev if t[0]<=e][-1]
   assert abs(S('Treasury').Cells(22,c).Value-close)<.00001
   assert abs(S('Treasury').Cells(23,c).Value-max([0,driver.Range('F27').Value-S('Treasury').Cells(20,c).Value]+[t[14] for t in ev if b<=t[0]<=e]))<.00001
  rows.append([label,len(err),max(err),S('Checks').Range('B25').Value,S('Board').Range('H4').Value,*S('Risk').Range('B8:H8').Value[0]])
  print(rows[-1],flush=True)
 driver.Range('B4').Value='CUSTOM';driver.Range('E7').Value=-.4;a.CalculateFullRebuild()
 assert driver.Range('B35').Value=='INVALID' and S('Checks').Range('D25').Value=='FAIL'
 driver.Range('E7').Value=.06
 S('Balance').Range('Z6').Value=999999;a.CalculateFullRebuild()
 assert S('Checks').Range('D25').Value=='FAIL'
 print('Negative tests PASS')
 with open('validation.csv','w',newline='') as out:
  wt=csv.writer(out);wt.writerow('case comparisons max_abs_error q3_difference liquidity revenue27 EBITDA27 PAT27 CFO27 cash27 RCF27 peak_gap27'.split());wt.writerows(rows)
finally:
 a.Quit()

