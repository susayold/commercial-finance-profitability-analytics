import fs from 'node:fs/promises';
import path from 'node:path';
import {FileBlob, SpreadsheetFile,Workbook} from '@oai/artifact-tool';
const outputDir=process.argv[2] || process.cwd(), num='#,##0.000;(#,##0.000);"-";@', checkNum='0.000000;(0.000000);0.000000;@', fmtDate='dd-mmm-yyyy', font='Helvetica Neue';
const C={navy:'#233B50',blue:'#336B87',light:'#E8F1F6',line:'#C6D6E0',muted:'#556875',text:'#151E25',lemon:'#FFF4D3',input:'#164AA3',green:'#126642',neutral:'#F2F2F2',red:'#AD3636',redbg:'#FCE7E7',teal:'#D7EBE7',white:'#FFFFFF'};
const dates=Array.from({length:12},(_,i)=>new Date(Date.UTC(2025,i+1,0)));
const serial=d=>Math.round(d.getTime()/864e5+25569), round=x=>Math.round(x*1e9)/1e9, total=a=>a.reduce((x,y)=>x+y,0), col=i=>i<26?String.fromCharCode(65+i):col(Math.floor(i/26)-1)+col(i%26), R=d=>Math.abs(d)<1e-8?0:round(d);
const chartOf=[
 ['1000','Bank cash','BS'],['1010','Restricted escrow','BS'],['1100','Trade receivables','BS'],['1200','Inventory','BS'],['1300','Operating prepayments','BS'],['1500','Gross fixed assets','BS'],['1590','Accumulated depreciation','BS'],['2000','Trade payables','BS'],['2100','Operating accruals','BS'],['2200','Funded borrowing','BS'],['2210','CapEx payables','BS'],['2300','Current income tax payable','BS'],['3000','Opening equity','BS'],
 ['4000','Net sales','P&L'],['5000','Cost of sales','P&L'],['6100','Recurring operating costs','P&L'],['6110','One-time clean-up cost','P&L'],['6120','Non-operating gain in seller EBITDA','P&L'],['6300','Depreciation','P&L'],['6500','Interest','P&L'],['6700','Income tax','P&L']
];
const opening=[.8,.2,1.1,2.4,.2,5.5,-1.2,-1.5,-.5,-3.9,-.15,0];
opening.push(R(-total(opening)),0,0,0,0,0,0,0,0);
const bal=Object.fromEntries(chartOf.map(([key],i)=>[key,opening[i]])); const journal=[], source={};
const rev=[1.24,1.31,1.35,1.38,1.43,1.48,1.5,1.52,1.54,1.64,1.76];
rev.push(R(18-total(rev)));
const normalized=[1.8,1.9,2.1,2.1,2.2,2.3,2.4,2.4,2.5,2.7,3.0,3.4];
const tradeAR=[1.1,1.12,1.18,1.19,1.23,1.25,1.28,1.30,1.32,1.35,1.4,1.5], opAP=[1.48,1.49,1.51,1.52,1.54,1.56,1.58,1.59,1.62,1.66,1.70,1.76], opAcc=[.52,.53,.54,.54,.55,.55,.56,.56,.58,.60,.62,.65];
for(const [i,date] of dates.entries()){
 const b0={...bal}, period=serial(date), ym=date.toISOString().slice(0,7); let n=0;
 const post=(dr,cr,value,doc,memo)=>{
   const amt=R(value);if(amt===0)return;
   const ident='NB-'+ym+'-'+String(++n).padStart(2,'0');
   const p=(acct,signed,line)=>{bal[acct]=R(bal[acct]+signed);journal.push([ident,period,line,acct,doc,signed,memo]);};
   p(dr,amt,1);p(cr,-amt,2);
 };
 const sales=rev[i], cogs=R(.61*sales), oa=tradeAR[i], ap=opAP[i], acr=opAcc[i], prep=.2, iv=R(normalized[i]-oa-prep+ap+acr), recurring=R(.19*sales-.13/12);
 const special=i===7?.25:0,gain=i===9?.12:0,da=(i<11?.083333333:.083333337),interest=.025,tax=R(.2*(sales-cogs-recurring-special+gain-da-interest));
 const newBuy=R(cogs+iv-b0['1200']);
 post('1100','4000',sales,'SIM-SALES-'+ym,'Net product invoices');
 post('1000','1100',b0['1100']+sales-oa,'SIM-AR-'+ym,'Customer collections');
 post('1200','2000',newBuy,'SIM-INV-'+ym,'Inventory receipts');
 post('5000','1200',cogs,'SIM-COGS-'+ym,'Cost of goods issued');
 post('2000','1000',-b0['2000']+newBuy-ap,'SIM-AP-'+ym,'Trade supplier payments');
 post('1300','1000',prep-b0['1300'],'SIM-PRE-'+ym,'Change in operating prepayments');
 post('6100','2100',recurring,'SIM-OPEX-'+ym,'Recurring operating charges');
 post('2100','1000',-b0['2100']+recurring-acr,'SIM-ACR-'+ym,'Operating accrual settlement');
 post('6110','1000',special,'SIM-Q01-2025-08','One-time clean-up invoice; paid in FY2025');
 post('1000','6120',gain,'SIM-Q02-2025-10','Non-operating supplier claim settlement');
 post('6300','1590',da,'SIM-FA-'+ym,'Depreciation');
 post('6500','1000',interest,'SIM-INT-'+ym,'Interest charged and paid');
 post('6700','2300',tax,'SIM-TAX-'+ym,'Illustrative current tax charge');
 post('2300','1000',-b0['2300'],'SIM-TAXPAY-'+ym,'Prior-month tax payment');
 post('1500','1000',.04,'SIM-CAPEX-'+ym,'Cash CapEx');
 if(i===8)post('1500','2210',.1,'SIM-CAPEX-2025-09-B','CapEx received on credit (not trade AP)');
 if(i<6)post('1000','2200',.1,'SIM-BANK-'+ym,'Funded draw');
 source[period]=chartOf.map(([k,,basis])=>basis==='BS'?bal[k]:R(bal[k]-b0[k]));
}
const closeDate=serial(new Date(Date.UTC(2026,0,31))); const nwcInputs=[
 ['NWC-AR','Trade receivables',1.40,1.42,'SIM-CLOSE-AR','Collection and cutoff tested in the scenario.'],
 ['NWC-INV','Saleable inventory',3.20,2.95,'SIM-CLOSE-INV','Inventory count and reserve basis reduce eligible stock.'],
 ['NWC-PRE','Operating prepayments',.20,.18,'SIM-CLOSE-PRE','Only transferable operating balances.'],
 ['NWC-AP','Trade payables',1.75,1.77,'SIM-CLOSE-AP','Exclude the CapEx payable from trade AP.'],
 ['NWC-ACR','Operating accruals',.65,.68,'SIM-CLOSE-ACR','Separate transaction expenses from operations.']
], debtInputs=[
 ['ND-CASH','Cash before restrictions',1.05,1.10,'SIM-CLOSE-BANK','Balance-sheet cash including restricted cash.'],
 ['ND-REST','Restricted escrow',.30,.30,'SIM-CLOSE-ESCROW','Included above; cannot be transferred to buyer.'],
 ['ND-DEBT','Funded debt / payoff',4.50,4.50,'SIM-CLOSE-PAYOFF','Agreed payoff amount and release conditions.'],
 ['ND-CAPX','CapEx payable / debt-like',.25,.30,'SIM-CLOSE-CAPEX','Once in debt-like only, outside operating AP.'],
 ['FEE-SLR','Unpaid seller deal fees',.15,.20,'SIM-CLOSE-FEES','A separate SPA deduction; outside net debt and NWC.']
];
const nbW=Workbook.create({defaultFont:font});
try {nbW.calculationSettings={...nbW.calculationSettings,mode:'autoNoTable',iterate:true,iterateCount:100,iterateDelta:.001};}catch{}
const ids=['00_ReadMe','01_Tracker','02_TB_GL','03_QoE','04_NWC','05_NetDebt','06_Closing','07_QA'];
const sh=Object.fromEntries(ids.map(name=>[name,nbW.worksheets.add(name)]));
const ref=(i,a)=>"='"+ids[i]+"'!"+a;
const at=(s,a,v)=>{s.getRange(a).values=[[v]];};
const fx=(s,a,f,lnk=false)=>{const t=s.getRange(a);t.formulas=[[f]];if(lnk)t.format.font.color=C.green;};
const frow=(s,row,cs,forms)=>{s.getRange(cs+row+':'+col(cs.charCodeAt(0)-65+forms.length-1)+row).formulas=[forms];};
const arr=(s,r,c,rows)=>{s.getRangeByIndexes(r-1,c-1,rows.length,rows[0].length).values=rows;};
const box=(s,a)=>{const f=s.getRange(a).format;f.fill=C.lemon;f.font.color=C.input;};
const numbers=(s,a,fmt=num)=>{const r=s.getRange(a);r.setNumberFormat(fmt);r.format.horizontalAlignment='right';};
const badge=(s,a)=>{const q=s.getRange(a);for(const text of ['Input needed','Review','OPEN','MISMATCH','FAIL'])q.conditionalFormats.add('containsText',{text,format:{fill:C.redbg,font:{bold:true,color:C.red}}});};
const band=(s,r,name,last)=>{const x=s.getRange('B'+r+':'+last+r);x.format.fill=C.light;x.format.font.bold=true;x.format.font.color=C.navy;x.format.rowHeight=17;at(s,'B'+r,name);at(s,'A'+r,'x');s.getRange('A'+r).format.font.color=C.line;};
const head=(s,r,row)=>{arr(s,r,2,[row]);const q=s.getRange('B'+r+':'+col(row.length)+r);q.format.fill=C.neutral;q.format.font.bold=true;q.format.font.color=C.navy;q.format.rowHeight=14;q.format.horizontalAlignment='center';};
const line=(s,r,last,kind='light')=>{const q=s.getRange('B'+r+':'+last+r);q.format.fill=kind==='main'?C.teal:C.light;q.format.font.bold=true;q.format.borders={top:{style:'thin',color:C.line}};q.format.rowHeight=14;};
const standard=(i,title,last,range,widths)=>{const s=sh[ids[i]], a=s.getRange('A2:'+last+range);s.showGridLines=false;a.format.font={name:font,size:10,color:C.text};a.format.rowHeight=14;a.format.verticalAlignment='center';s.getRange('A:A').format.columnWidth=2.83203125;
 widths.forEach((w,j)=>s.getRange(col(j+1)+':'+col(j+1)).format.columnWidth=w);
 at(s,'B2',title);s.getRange('B2').format.font={name:font,size:14,bold:true,color:C.navy};s.getRange('B2:'+last+'2').format.borders={bottom:{style:'thin',color:C.line}};s.getRange('B2').format.rowHeight=23;
 at(s,'B3',ids[i]);s.getRange('B3').format.font.color=C.muted;
 s.tabColor=i===0||i===6?C.navy:i===2?'#C79B68':i===7?C.green:C.blue;
 s.printLayout={...s.printLayout,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0};
 return s;};
const note=(s,r,a,text)=>{at(s,a+r,text);s.getRange(a+r).format.font.color=C.muted;s.getRange(a+r).format.font.italic=true;};
const login=standard(0,'NovaBite Foods buyer financial diligence','E',36,[46,18,33,70]);
const t=standard(1,'Evidence and buyer requests','H',40,[14,27,42,16,21,38,49]);
const gl=standard(2,'Seller trial balance and journal reconstruction','S',650,[13,39,12,14,...Array(12).fill(12),15,17]);
const q=standard(3,'Quality of earnings','I',30,[38,40,15,16,27,17,17,53]);
const nw=standard(4,'Normalized working capital and closing proceeds','K',43,[14,16,15,15,15,15,19,16,16,19]);
const nd=standard(5,'Net debt and seller fees','H',32,[21,38,17,17,27,53,17]);
const cl=standard(6,'Closing statements and buyer price bridge','F',45,[44,20,20,18,57]);
const qa=standard(7,'Reconciliations and acceptance checks','E',36,[43,18,18,47]);
login.getRange('B5').format.font.color=C.navy;note(login,5,'B','Illustrative 100% acquisition of a fictional FMCG target. All workbook numbers are synthetic.');
band(login,7,'Buyer readout (VND bn)','E');
head(login,8,['Metric','Amount','Basis','Interpretation']);
const cov=[
 ['FY2025 net sales',ref(3,'C6'),'12 synthetic months','Seller trial balance linked to the journal.'],
 ['Seller EBITDA',ref(3,'C7'),'FY2025 baseline','Before accepted buyer adjustments.'],
 ['Buyer-maintainable EBITDA',ref(3,'C22'),'FY2025 standalone','Buyer synergies and unverified add-backs excluded.'],
 ['Indicative enterprise value',ref(6,'C11'),'At 8.5x initially','Valuation indication; not the price in the signed case.'],
 ['As-signed enterprise value',ref(6,'C15'),'Closing agreement','Agreed price is not reset automatically by QoE.'],
 ['Estimated cash payment',ref(6,'C23'),'Seller estimate','Measured at the same date as the buyer final.'],
 ['Final signed cash payment',ref(6,'D23'),'Buyer final','Includes working capital, net debt and seller fees.'],
 ['Post-close true-up',ref(6,'E23'),'Final less estimate','Negative means less cash is paid to the seller.'],
 ['Hypothetical renegotiated payment',ref(6,'D25'),'Illustrative only','Equals final cash payment using indicative EV instead.']
];cov.forEach((a,i)=>{const r=9+i;at(login,'B'+r,a[0]);fx(login,'C'+r,a[1]);at(login,'D'+r,a[2]);at(login,'E'+r,a[3]);});numbers(login,'C9:C17');[11,15,16].forEach(r=>line(login,r,'E','main'));badge(login,'C9:C17');
band(login,20,'Reviewer walkthrough','E');
[['1. Verify the source','02_TB_GL','Source TB and reconstructed balances, then journal and evidence IDs.'],['2. Inspect the adjustments','03_QoE / 04_NWC / 05_NetDebt','Reported earnings are unchanged. Only supported adjustments enter the buyer view.'],['3. Compare the closing statements','06_Closing','Edit copies of dated estimates or buyer inputs to test a price term.'],['4. Sign off conclusions','01_Tracker / 07_QA','Requests left open are visible. Checks do not override closing terms.']].forEach((a,i)=>{let r=22+i;at(login,'B'+r,a[0]);at(login,'D'+r,a[1]);at(login,'E'+r,a[2]);});
note(login,28,'B','All financial amounts are VND billions unless labeled otherwise.');
note(login,29,'B','Historical data: January–December 2025. Hypothetical measurement date: 31 January 2026.');
note(login,30,'B','Synthetic evidence IDs identify training artifacts, not actual customer documents.');
band(t,5,'Priority requests and evidence register','H');
head(t,7,['Request ID','Workstream','Question / document','State','Owner','Evidence IDs','Price or diligence action']);
const track=[
 ['RQ-01','01 Earnings','One-off clean-up: verify both GL postings and vendor invoice.','CLOSED','Buyer FDD','SIM-Q01-2025-08','Include 0.25 add-back in fixture only.'],
 ['RQ-02','01 Earnings','Confirm the supplier settlement is non-operating and non-recurring.','CLOSED','Buyer FDD','SIM-Q02-2025-10','Remove the 0.12 gain in standalone earnings.'],
 ['RQ-03','01 Earnings','Confirm a replacement scope and annual market rate.','CLOSED','Buyer operations','SIM-Q03-RATE','Deduct 0.08 for the modeled standalone service.'],
 ['RQ-04','01 Earnings','Seller cost-saving add-back: request contract and run-rate proof.','OPEN','Seller finance','SIM-Q04-REQUEST','Exclude from buyer EBITDA until evidenced.'],
 ['RQ-05','02 NWC','Obtain aged inventory, cycle counts and sales after the measurement date.','OPEN','Buyer controller','SIM-CLOSE-INV / SIM-CLOSE-AR','Hold inventory sign-off pending count and reserve support.'],
 ['RQ-06','02 NWC','Reconcile the cutoff for supplier credits, rebates and customer returns.','OPEN','Seller controller','SIM-Q06-REQUEST','Do not infer an extra adjustment; retain a diligence condition.'],
 ['RQ-07','03 Net debt','Obtain a payoff letter and restricted-cash statement.','CLOSED','Buyer treasury','SIM-CLOSE-PAYOFF / SIM-CLOSE-ESCROW','Separate funded debt and exclude escrow from eligible cash.'],
 ['RQ-08','04 Closing','Obtain CapEx invoices and unpaid seller advisor fees at cutoff.','CLOSED','Buyer legal / finance','SIM-CLOSE-CAPEX / SIM-CLOSE-FEES','Split debt-like CapEx and seller fees. Never classify as NWC.']
];
arr(t,8,2,track);box(t,'E8:F15');t.getRange('E8:E15').dataValidation={rule:{type:'list',values:['OPEN','IN REVIEW','CLOSED']}};badge(t,'E8:E15');
t.getRange('D8:D15').format.wrapText=true;t.getRange('G8:H15').format.wrapText=true;t.getRange('B8:H15').format.rowHeight=29;
at(t,'B18','Open requests');fx(t,'C18','=COUNTIF(E8:E15,"OPEN")+COUNTIF(E8:E15,"IN REVIEW")');line(t,18,'H');
band(t,21,'Source and classification conventions','H');note(t,23,'B','SIM-MTB: read-only-at-release extract; SIM-GL: independently reaggregated workbook journal; both synthetic.');
note(t,24,'B','Each row includes a document key. Source figures can be replaced when preparing a separate work sample.');
note(t,26,'B','Design reference: VietNova’s original NovaBite acquisition screen (synthetic).');
const xref='https://github.com/susayold/commercial-finance-profitability-analytics/blob/eae5736115ae3746eecc7ffa5e28e936dbe32a47/docs/MNA_ACCRETION_DILUTION.md';
at(t,'B27',xref);t.getRange('B27').format.font.underline='single';t.getRange('B27').format.font.color=C.blue;

band(gl,5,'Seller synthetic trial balance (VND bn, debit less credit)','S');note(gl,6,'B','Balance-sheet rows are end-of-month stocks. P&L rows are single-month flows. FY balance sheet is December only.');
head(gl,8,['Account','Account name','Basis','Opening',...Array(12).fill(''),'FY2025','Max TB vs GL']);
arr(gl,8,6,[dates.map(serial)]);gl.getRange('F8:Q8').setNumberFormat('mmm-yy"A"');
arr(gl,9,2,chartOf.map(([id,name,bs],j)=>[id,name,bs,opening[j],...dates.map(a=>source[serial(a)][j])]));
numbers(gl,'E9:R31');numbers(gl,'S9:S29',checkNum);
const glSt=76, glEnd=glSt+journal.length-1;
for(let i=0;i<21;i++){
 const r=9+i,b=37+i; const diffs=dates.map((_,j)=>'ABS('+col(5+j)+r+'-'+col(5+j)+b+')');
 fx(gl,'R'+r,'=IF(D'+r+'="BS",Q'+r+',SUM(F'+r+':Q'+r+'))');
 fx(gl,'S'+r,'=MAX('+diffs.join(',')+')');
}
at(gl,'B30','Source amount completeness');
at(gl,'B31','Seller TB BS + YTD P&L residual');
dates.forEach((_,j)=>{const c=col(5+j);fx(gl,c+'30','=COUNT('+c+'9:'+c+'29)');fx(gl,c+'31','=SUM('+c+'9:'+c+'21)+SUM($F$22:'+c+'29)');});
numbers(gl,'F31:Q31',checkNum);
band(gl,34,'Rebuilt trial balance (from synthetic journal)','S');
head(gl,36,['Account','Account name','Basis','Opening',...Array(12).fill(''),'FY2025','']);
dates.forEach((_,j)=>fx(gl,col(5+j)+'36','='+col(5+j)+'8'));gl.getRange('F36:Q36').setNumberFormat('mmm-yy"A"');
for(let i=0;i<21;i++){
 const r=37+i,a=9+i;
 ['B','C','D','E'].forEach(c=>fx(gl,c+r,'='+c+a));
 for(let j=0;j<12;j++){
  const c=col(5+j);
  fx(gl,c+r,'=IF($D'+r+'="BS",$E'+r+'+SUMIFS($G$'+glSt+':$G$'+glEnd+',$E$'+glSt+':$E$'+glEnd+',$B'+r+',$C$'+glSt+':$C$'+glEnd+',"<="&'+c+'$36),SUMIFS($G$'+glSt+':$G$'+glEnd+',$E$'+glSt+':$E$'+glEnd+',$B'+r+',$C$'+glSt+':$C$'+glEnd+','+c+'$36))');
 }
 fx(gl,'R'+r,'=IF(D'+r+'="BS",Q'+r+',SUM(F'+r+':Q'+r+'))');
}
numbers(gl,'E37:R57');
at(gl,'B59','Journal period debit/credit residual'); at(gl,'B60','Rebuilt BS + YTD P&L residual');
for(let j=0;j<12;j++){const c=col(j+5);fx(gl,c+'59','=SUMIFS($G$'+glSt+':$G$'+glEnd+',$C$'+glSt+':$C$'+glEnd+','+c+'$36)');fx(gl,c+'60','=SUM('+c+'37:'+c+'49)+SUM($F$50:'+c+'57)');}
numbers(gl,'F59:Q60',checkNum);[30,31,59,60].forEach(r=>line(gl,r,'Q'));
at(gl,'B62','Journal balance by entry (largest absolute residual)');fx(gl,'F62','=MAX(I'+glSt+':I'+glEnd+')');numbers(gl,'F62',checkNum);
at(gl,'B63','Actual FY data readiness');fx(gl,'F63','=IF(AND(MIN(F30:Q30)=21,MAX(S9:S29)<=0.000001,MAX(MAX(F31:Q31),-MIN(F31:Q31))<=0.000001),"Ready","Input needed")');badge(gl,'F63');
band(gl,72,'Synthetic journal (same entity; all amounts in VND bn)','I');
head(gl,75,['Journal ID','Period end','Line','Account','Evidence ID','Debit / (credit)','Explanation','JE residual']);
arr(gl,glSt,2,journal);gl.getRange('C'+glSt+':C'+glEnd).setNumberFormat('dd-mmm-yy');numbers(gl,'G'+glSt+':G'+glEnd);numbers(gl,'I'+glSt+':I'+glEnd,checkNum);
gl.getRange('C'+glSt).formulas;
gl.getRange('I'+glSt+':I'+glEnd).formulas=journal.map((_,i)=>['=ABS(SUMIFS($G$'+glSt+':$G$'+glEnd+',$B$'+glSt+':$B$'+glEnd+',B'+(glSt+i)+'))']);
gl.getRange('B:B').format.columnWidth=31;gl.getRange('H:H').format.columnWidth=16;gl.getRange('N:N').format.columnWidth=12;gl.getRange('F:F').format.columnWidth=23;
gl.freezePanes.freezeRows(8);

band(q,5,'Seller EBITDA basis (VND bn)','I');
const qq=[
 [6,'FY2025 net sales', "=-'02_TB_GL'!R22"],[7,'Seller EBITDA', '=C6-SUM(C8:C11)'],[8,'Cost of sales',ref(2,'R23')],[9,'Recurring operating costs',ref(2,'R24')],[10,'One-time clean-up cost',ref(2,'R25')],[11,'Non-operating settlement gain',ref(2,'R26')]
];for(const [r,l,f] of qq){at(q,'B'+r,l);fx(q,'C'+r,f,f.includes('02_TB_GL'));}numbers(q,'C6:C11');line(q,7,'I');
band(q,13,'Adjustment decisions','I');
head(q,14,['Evidence ID','Normalization item','Class','Signed amount','Evidence','Decision','Accepted amount','Buyer view']);
const qdata=[
 ['Q-01','Clean-up invoice: non-recurring cost','SELLER',null,'SIM-Q01-2025-08','ACCEPTED',null,'Matches paid GL cost and the fixture invoice.'],
 ['Q-02','Supplier claim settlement','SELLER',null,'SIM-Q02-2025-10','ACCEPTED',null,'Remove a non-operating gain included in EBITDA.'],
 ['Q-03','Annual standalone service gap','STANDALONE',-.08,'SIM-Q03-RATE','ACCEPTED',null,'Replacement services reduce maintainable EBITDA.'],
 ['Q-04','Seller operating add-back','SELLER',.15,'','OPEN',null,'No contract or support supplied; do not include.'],
 ['Q-05','Buyer procurement savings','BUYER SYNERGY',.20,'SIM-Q05-SYNERGY','EXCLUDED',null,'Buyer-specific benefit; never standalone EBITDA.']
];arr(q,15,2,qdata);
fx(q,'E15','=C10');fx(q,'E16','=C11');
q.getRange('D15:D19').dataValidation={rule:{type:'list',values:['SELLER','STANDALONE','BUYER SYNERGY']}};
q.getRange('G15:G19').dataValidation={rule:{type:'list',values:['ACCEPTED','OPEN','EXCLUDED']}};
box(q,'E17:E19');box(q,'F15:G19');badge(q,'G15:G19');badge(q,'H15:H19');
for(let r=15;r<=19;r++)fx(q,'H'+r,'=IF(D'+r+'="BUYER SYNERGY",0,IF(G'+r+'="ACCEPTED",IF(AND(COUNT(E'+r+')=1,LEN(F'+r+')>0),E'+r+',"Input needed"),IF(OR(G'+r+'="OPEN",G'+r+'="EXCLUDED"),0,"Input needed")))');
at(q,'B21','Accepted adjustment total');fx(q,'C21','=IF(COUNT(H15:H19)=ROWS(H15:H19),SUM(H15:H19),"Input needed")');
at(q,'B22','Buyer-maintainable EBITDA');fx(q,'C22','=IF(AND(COUNT(C21)=1,\'02_TB_GL\'!F63="Ready"),SUM(C7,C21),"Input needed")');
at(q,'B23','FY2025 buyer EBITDA margin');fx(q,'C23','=IF(COUNT(C22)=1,IFERROR(C22/C6,"n.a."),"Input needed")');q.getRange('C23').setNumberFormat('0.0%');
numbers(q,'E15:E19');numbers(q,'H15:H19');numbers(q,'C21:C22');[21,22].forEach(r=>line(q,r,'I',r===22?'main':'light'));badge(q,'C21:C23');note(q,25,'B','The seller add-back and buyer synergy are intentionally not included. The GL already contains Q-01 and Q-02.');
q.getRange('C:C').format.columnWidth=38;q.getRange('D:D').format.columnWidth=19;q.getRange('I15:I19').format.wrapText=true;q.getRange('B15:I19').format.rowHeight=28;

band(nw,5,'Normalized historical operating working capital (VND bn)','K');
head(nw,7,['Month end','Trade AR','Inventory','Prepaid','Trade AP','Op. accruals','Reported NWC','Adjustment','Normalized NWC','Evidence']);
const invCol=[11,12,13,16,17];
dates.forEach((d,j)=>{const r=8+j,c=col(5+j);fx(nw,'B'+r,ref(2,c+'8'),true);numbers(nw,'B'+r,'mmm-yy"A"');invCol.forEach((src,k)=>{const s=col(2+k);fx(nw,s+r,(k>=3?"=-'02_TB_GL'!":"='02_TB_GL'!")+c+src,true);});fx(nw,'H'+r,'=SUM(C'+r+':E'+r+')-SUM(F'+r+':G'+r+')');at(nw,'I'+r,0);fx(nw,'J'+r,'=IF(COUNT(I'+r+')=1,SUM(H'+r+':I'+r+'),"Input needed")');at(nw,'K'+r,'SIM-MTB');});
box(nw,'I8:I19');numbers(nw,'C8:J19');badge(nw,'J8:J19');
band(nw,21,'Peg selection and seasonality','K');
at(nw,'B22','12-month mean');fx(nw,'D22','=IF(AND(COUNT(J8:J19)=12,\'02_TB_GL\'!F63="Ready"),AVERAGE(J8:J19),"Input needed")');at(nw,'E22','Reference only. Assess seasonality and required inventory at closing.');
at(nw,'B23','12-month median');fx(nw,'D23','=IF(COUNT(J8:J19)=12,MEDIAN(J8:J19),"Input needed")');at(nw,'E23','Lower weight on the December restocking spike.');
at(nw,'B24','December NWC');fx(nw,'D24','=J19');at(nw,'E24','Compare the closing month with equivalent prior-season balances.');
at(nw,'B25','As-signed peg');at(nw,'D25',2.4);box(nw,'D25');at(nw,'E25','Illustrative SPA term. Editing historical balances does not rewrite it.');
numbers(nw,'D22:D25');badge(nw,'D22:D25');line(nw,25,'K','main');
band(nw,27,'Comparative closing operating working capital (VND bn)','H');
head(nw,29,['Account ID','Operating component','Seller estimate','Buyer final','Evidence ID','Classification note','ID count']);
arr(nw,30,2,nwcInputs);for(let r=30;r<=34;r++)fx(nw,'H'+r,'=IF(LEN(B'+r+')>0,COUNTIF($B$30:$B$34,B'+r+')+COUNTIF(\'05_NetDebt\'!$B$9:$B$13,B'+r+'),0)');box(nw,'D30:E34');numbers(nw,'D30:E38');nw.getRange('B:B').format.columnWidth=24;nw.getRange('C:C').format.columnWidth=23;nw.getRange('F:F').format.columnWidth=26;nw.getRange('G:G').format.columnWidth=20;nw.getRange('D:D').format.columnWidth=18;nw.getRange('E:E').format.columnWidth=18;
at(nw,'B36','Closing NWC');at(nw,'B37','As-signed peg');at(nw,'B38','NWC less peg');
for(const a of ['D','E']){
 fx(nw,a+'36','=IF(COUNT('+a+'30:'+a+'34)=5,SUM('+a+'30:'+a+'32)-SUM('+a+'33:'+a+'34),"Input needed")');
 fx(nw,a+'37','=IF(COUNT($D$25)=1,$D$25,"Input needed")');
 fx(nw,a+'38','=IF(COUNT('+a+'36:'+a+'37)=2,'+a+'36-'+a+'37,"Input needed")');
}
badge(nw,'D36:E38');[36,38].forEach(r=>line(nw,r,'G',r===38?'main':'light'));nw.freezePanes.freezeRows(7);

band(nd,5,'Closing cash, debt and transaction items (VND bn)','H');
head(nd,8,['Account ID','Item','Seller estimate','Buyer final','Evidence ID','Treatment','ID count']);
arr(nd,9,2,debtInputs);for(let r=9;r<=13;r++)fx(nd,'H'+r,'=IF(LEN(B'+r+')>0,COUNTIF($B$9:$B$13,B'+r+')+COUNTIF(\'04_NWC\'!$B$30:$B$34,B'+r+'),0)');
box(nd,'D9:E13');numbers(nd,'D9:E21');nd.getRange('G9:G13').format.wrapText=true;nd.getRange('B9:G13').format.rowHeight=27;
at(nd,'B16','Eligible cash');at(nd,'B17','Funded debt');at(nd,'B18','Other debt-like');at(nd,'B19','Net debt');at(nd,'B20','Seller transaction expenses');
for(const a of ['D','E']){
 fx(nd,a+'16','=IF(AND(COUNT('+a+'9:'+a+'10)=2,'+a+'10>=0,'+a+'9>='+a+'10),'+a+'9-'+a+'10,"Input needed")');
 for(const [rr,ss] of [[17,11],[18,12],[20,13]])fx(nd,a+rr,'=IF(AND(COUNT('+a+ss+')=1,'+a+ss+'>=0),'+a+ss+',"Input needed")');
 fx(nd,a+'19','=IF(COUNT('+a+'16:'+a+'18)=3,SUM('+a+'17:'+a+'18)-'+a+'16,"Input needed")');
}
numbers(nd,'D16:E20');badge(nd,'D16:E20');[19,20].forEach(r=>line(nd,r,'G',r===19?'main':'light'));
note(nd,23,'B','Amounts are gross signed-source inputs except for restricted cash, which is deducted once.');
note(nd,24,'B','The classified CapEx payable never enters operating AP. Unpaid seller fees never enter net debt.');

band(cl,5,'Decision inputs and closing date','F');
at(cl,'B6','Measurement date');at(cl,'C6',closeDate);at(cl,'D6',closeDate);numbers(cl,'C6:D6',fmtDate);box(cl,'C6:D6');
fx(cl,'F6','=IF(AND(COUNT(C6:D6)=2,C6=D6),"Aligned","MISMATCH")');badge(cl,'F6');at(cl,'B7','Close item classification');fx(cl,'F7','=IF(AND(MIN(\'04_NWC\'!H30:H34,\'05_NetDebt\'!H9:H13)=1,MAX(\'04_NWC\'!H30:H34,\'05_NetDebt\'!H9:H13)=1),"Unique IDs","MISMATCH")');badge(cl,'F7');
at(cl,'B8','Executed base enterprise value');at(cl,'C8',30.6);box(cl,'C8');
at(cl,'B9','Indicative EBITDA multiple');at(cl,'C9',8.5);box(cl,'C9');numbers(cl,'C9','0.0"x"');
at(cl,'B10','Buyer-maintainable EBITDA');fx(cl,'C10',ref(3,'C22'),true);
at(cl,'B11','Indicative EV if repriced');fx(cl,'C11','=IF(AND(COUNT(C9:C10)=2,C9>0),C9*C10,"Input needed")');
numbers(cl,'C8');numbers(cl,'C10:C11');line(cl,11,'F');badge(cl,'C10:C11');
head(cl,14,['Cash payment bridge (VND bn)','Seller estimate','Buyer final','Final less estimate','Basis']);
const clRows=[
 [15,'Executed enterprise value','Fixed to the illustrative SPA in each statement.'],
 [16,'Less funded debt','Deduct the payoff amount.'],
 [17,'Less other debt-like items','Includes CapEx payable; not operating AP.'],
 [18,'Add freely available cash','Do not add restricted escrow.'],
 [19,'Add / (deduct) NWC adjustment','Closing NWC minus agreed peg.'],
 [20,'Less seller transaction expenses','Separate contractual deduction.'],
 [22,'Equity price before seller fees','Signed EV less debt plus eligible cash and NWC adjustment.'],
 [23,'Cash payment under signed terms','The difference in this row is the post-close true-up.'],
 [25,'Cash payment if parties renegotiate EV','Buyer price indication only, not a change to executed terms.'],
 [27,'True-up allocation residual','The sum of signed component changes must equal the true-up.'],
 [29,'Closing operating NWC','Operating amounts only; see 04_NWC for detail.'],
 [30,'Agreed NWC peg','Fixture uses an illustrative signed 2.40 VND bn peg.'],
 [31,'Net debt','Funded and debt-like items less eligible cash.']
];clRows.forEach(([r,l,n])=>{at(cl,'B'+r,l);at(cl,'F'+r,n);});
for(const [a,d] of [['C','D'],['D','E']]){
 fx(cl,a+'15','=IF(AND(COUNT($C$8)=1,$C$8>=0),$C$8,"Input needed")');
 for(const [r,ss,rr,sg] of [[16,5,17,-1],[17,5,18,-1],[18,5,16,1],[19,4,38,1],[20,5,20,-1],[29,4,36,1],[30,4,37,1],[31,5,19,1]]){
  const link="'"+ids[ss]+"'!"+d+rr;
  fx(cl,a+r,sg===1?'='+link:'=IF(COUNT('+link+')=1,-'+link+',"Input needed")',true);
 }
 fx(cl,a+'22','=IF(AND(COUNT('+a+'15:'+a+'19)=5,$F$6="Aligned",$F$7="Unique IDs"),SUM('+a+'15:'+a+'19),"Input needed")');
 fx(cl,a+'23','=IF(AND(COUNT('+a+'15:'+a+'20)=6,$F$6="Aligned",$F$7="Unique IDs"),SUM('+a+'15:'+a+'20),"Input needed")');
}
fx(cl,'D25','=IF(COUNT(D23,D15,$C$11)=3,D23+($C$11-D15),"Input needed")');
for(const r of [15,16,17,18,19,20,22,23,29,30,31])fx(cl,'E'+r,'=IF(COUNT(C'+r+':D'+r+')=2,D'+r+'-C'+r+',"Input needed")');
fx(cl,'E27','=IF(COUNT(E23,E15:E20)=7,ROUND(E23-SUM(E15:E20),9),"Input needed")');
numbers(cl,'C15:E31');numbers(cl,'E27',checkNum);badge(cl,'C15:E31');[22,23,25].forEach(r=>line(cl,r,'F',r!==22?'main':'light'));
note(cl,34,'B','Sign convention: amounts added to seller cash are positive. Deductions are negative.');
note(cl,35,'B','No escrow withholding, deferred consideration or earn-out in the NovaBite signed fixture.');

band(qa,5,'Base fixture controls (VND bn where applicable)','E');
head(qa,7,['Check','Observed','Fixture expected','Result']);
const audit=[
 ['Max seller TB vs journal', "=MAX('02_TB_GL'!S9:S29)",0,'Source and formula rebuild use distinct calculation paths.'],
 ['Monthly seller TB imbalance', "=MAX(MAX('02_TB_GL'!F31:Q31),-MIN('02_TB_GL'!F31:Q31))",0,'Each ending balance sheet plus YTD P&L balances.'],
 ['Max journal imbalance by entry',ref(2,'F62'),0,'Every debit/credit pair must balance.'],
 ['Synthetic annual net sales',ref(3,'C6'),18,'P&L output agrees to the original NovaBite baseline.'],
 ['Synthetic seller EBITDA',ref(3,'C7'),3.6,'Historical EBITDA remains at the original fixture baseline.'],
 ['Buyer-maintainable EBITDA',ref(3,'C22'),3.65,'Approved transformation only; OPEN and synergy excluded.'],
 ['Normalized NWC trailing mean',ref(4,'D22'),2.4,'Historical stock uses monthly observations.'],
 ['Buyer closing NWC',ref(4,'E36'),2.1,'Five operating accounts only.'],
 ['Buyer net debt',ref(5,'E19'),4,'Funded plus CapEx payable less unrestricted cash.'],
 ['Seller estimate under signed terms',ref(6,'C23'),26.45,'Excludes separately listed seller fee.'],
 ['Buyer final under signed terms',ref(6,'D23'),26.1,'Contractual base, working capital, net debt, fees.'],
 ['True-up, final less estimate',ref(6,'E23'),-.35,'Should differ from NWC adjustment (−0.30).'],
 ['Indicative payment if repriced',ref(6,'D25'),26.525,'Only the hypothetical base EV changes.'],
 ['True-up allocation residual',ref(6,'E27'),0,'Component changes reproduce payment difference.'],
 ['Unique closing line IDs',"=IF('06_Closing'!F7=\"Unique IDs\",1,0)",1,'Closing line IDs are mutually exclusive across schedules.']
];
audit.forEach(([l,f,e,reason],i)=>{const r=8+i;at(qa,'B'+r,l);fx(qa,'C'+r,f);at(qa,'D'+r,e);fx(qa,'E'+r,'=IF(COUNT(C'+r+')=1,IF(ABS(C'+r+'-D'+r+')<0.000001,"PASS","FAIL"),"Input needed")');at(qa,'F'+r,reason);});
qa.getRange('F:F').format.columnWidth=59;qa.getRange('B2:F2').format.borders={bottom:{style:'thin',color:C.line}};band(qa,5,'Base fixture controls (VND bn where applicable)','F');at(qa,'F7','Independent check basis');qa.getRange('F7').format.fill=C.neutral;qa.getRange('F7').format.font.bold=true;
numbers(qa,'C8:D22',checkNum);badge(qa,'E8:E22');
at(qa,'B23','Base fixture failures / missing');fx(qa,'C23','=ROWS(E8:E22)-COUNTIF(E8:E22,"PASS")');line(qa,23,'F','main');
note(qa,26,'B','Exact expected amounts apply to this base fixture only. Change a driver in a copy; explain the changed checks.');
note(qa,27,'B','These checks do not resolve the open commercial diligence requests.');
nbW.worksheets.setActiveWorksheet('00_ReadMe');
await fs.mkdir(outputDir,{recursive:true});
const chi=(s,c)=>s.getRange(c).values[0][0];
const assertEq=(v,e,label)=>{if(typeof e==='number'?typeof v!=='number'||Math.abs(v-e)>1e-6:v!==e)throw Error(label+' expected '+e+' got '+JSON.stringify(v));};
function readBaseline(w,expectedPass=true){
 const ss=i=>w.worksheets.getItem(ids[i]), v=(i,a)=>chi(ss(i),a);
 for(const [i,a,e] of [[1,'E12','OPEN'],[1,'C18',3],[2,'F63','Ready'],[3,'C6',18],[3,'C7',3.6],[3,'C22',3.65],[4,'D22',2.4],[4,'E36',2.10],[5,'E19',4],[6,'C11',31.025],[6,'C23',26.45],[6,'D23',26.10],[6,'E23',-.35],[6,'D25',26.525],[7,'C23',0]])assertEq(v(i,a),e,'base '+ids[i]+'!'+a);
}
nbW.recalculate();
readBaseline(nbW);
const pngdir=path.join(outputDir,'render');await fs.mkdir(pngdir,{recursive:true});
for(const [i,range] of ['A1:E30','A1:H16','A1:S17','A1:I25','A1:K26','A1:G24','A1:F34','A1:F26'].entries()){
 try{const blob=await nbW.render({sheetName:ids[i],range,scale:1.15,format:'png'});await fs.writeFile(path.join(pngdir,ids[i]+'.png'),new Uint8Array(await blob.arrayBuffer()));}catch(e){console.error('render '+ids[i]+': '+e.message);}
}
const saved=path.join(outputDir,'NovaBite_FDD.xlsx');
const out=await SpreadsheetFile.exportXlsx(nbW);await out.save(saved);
const rowCsv=a=>a.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',');
await fs.writeFile(path.join(outputDir,'synthetic_seller_tb.csv'),[['account','name','basis','opening',...dates.map(d=>d.toISOString().slice(0,10))],...chartOf.map(([key,label,basis],i)=>[key,label,basis,opening[i],...dates.map(d=>source[serial(d)][i])])].map(rowCsv).join('\n')+'\n');
await fs.writeFile(path.join(outputDir,'synthetic_gl.csv'),[['je_id','period_end','line','account','evidence_id','debit_less_credit_vnd_bn','description'],...journal.map(r=>r.map((v,i)=>i===1?new Date((v-25569)*864e5).toISOString().slice(0,10):v))].map(rowCsv).join('\n')+'\n');

const evRows=[...nwcInputs.map(a=>[...a,'OPERATING_NWC']),...debtInputs.map(a=>[...a.slice(0,6),a[0]==='FEE-SLR'?'SELLER_FEES':'CASH_OR_DEBT'])];
await fs.writeFile(path.join(outputDir,'synthetic_closing_evidence.csv'),[['line_id','item','seller_estimate_vnd_bn','buyer_final_vnd_bn','evidence_id','treatment','classification','measurement_date','evidence_class'],...evRows.map(a=>[...a,'2026-01-31','SYNTHETIC_FIXTURE'])].map(rowCsv).join('\n')+'\n');
const re=await SpreadsheetFile.importXlsx(await FileBlob.load(saved));
re.recalculate();readBaseline(re);
const s=i=>re.worksheets.getItem(ids[i]), vv=(i,a)=>chi(s(i),a), adj=(i,a,x)=>{at(s(i),a,x);re.recalculate();};
const tests=[];
function test(name,edits,checks){const prev=edits.map(([i,a])=>vv(i,a));for(const [i,a,x] of edits)at(s(i),a,x);re.recalculate();for(const [i,a,e] of checks)assertEq(vv(i,a),e,name+' '+ids[i]+'!'+a);edits.forEach(([i,a],j)=>at(s(i),a,prev[j]));re.recalculate();readBaseline(re);tests.push(name);}
test('Signed EV independent of QoE',[[3,'E17',-.18]],[[3,'C22',3.55],[6,'C11',30.175],[6,'D23',26.10],[6,'D25',25.675]]);
test('NWC 0.10 passes through true-up',[[4,'E31',3.05]],[[4,'E36',2.20],[6,'D23',26.20],[6,'E23',-.25],[6,'C23',26.45]]);
test('Missing closing source does not show a price',[[4,'E31',null]],[[4,'E36','Input needed'],[6,'D23','Input needed'],[6,'C23',26.45]]);
test('Zero is valid and changes cash',[[5,'E10',0]],[[5,'E16',1.10],[6,'D23',26.40],[6,'C23',26.45]]);
test('Different measurement dates block comparison',[[6,'D6',closeDate+1]],[[6,'F6','MISMATCH'],[6,'D23','Input needed'],[3,'C22',3.65]]);
test('OPEN add-back needs evidence even if marked accepted',[[3,'G18','ACCEPTED']],[[3,'H18','Input needed'],[3,'C22','Input needed'],[6,'D23',26.10],[6,'D25','Input needed']]);
test('Buyer synergy never enters standalone EBITDA',[[3,'G19','ACCEPTED']],[[3,'H19',0],[3,'C22',3.65],[6,'C11',31.025]]);
test('Duplicate closing account blocks signed pricing',[[4,'B33','ND-CAPX']],[[6,'F7','MISMATCH'],[6,'D23','Input needed'],[6,'C11',31.025]]);
const echeck=await re.inspect({kind:'match',searchTerm:'#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',options:{useRegex:true,maxResults:25},summary:'formula errors in reopened XLSX'});
await fs.writeFile(path.join(outputDir,'qa_workbook.json'),JSON.stringify({status:'PASS',engine:'artifact-tool, reopened exported XLSX',workbook:saved.split('/').at(-1),journal_lines:journal.length,journal_balanced_entries:journal.length/2,months:12,base_fixture_checks:15,tracker_rq05_status:'OPEN',tracker_open_requests:3,what_if_tests:tests,fee_excluded_equity_bn:{signed:26.30,repriced:26.725},signed_final_cash_bn:26.10,true_up_bn:-.35,formula_scan:echeck.ndjson},null,2)+'\n');
console.log(JSON.stringify({saved,journal:journal.length,checks:15,tests}));
