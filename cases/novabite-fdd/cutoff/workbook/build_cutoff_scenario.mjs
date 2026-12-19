import { Workbook, SpreadsheetFile } from "@oai/artifact-tool";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import vm from "node:vm";

const [snapshotPath, fixturePath, out] = process.argv.slice(2);
if (!snapshotPath || !fixturePath || !out) throw Error("Usage: node build_cutoff_scenario.mjs workbook-data.js synthetic_po_gl_batch_result.json output-dir");
const sandbox = { window: {} };
vm.runInNewContext((await readFile(snapshotPath, "utf8")), sandbox, { timeout: 1500 });
const frozen = sandbox.window.NOVABITE_WORKBOOK;
const result = JSON.parse(await readFile(fixturePath, "utf8"));
if (frozen.gitBlob !== "25eb85ebe8648c26cfbabeea3a72c1ffa36f8b7a" ||
    result.status !== "RECONCILED_IN_TRAINING_ONLY" || result.detail.length !== 2) throw Error("Unexpected source snapshot or PO exercise");
const source = (sheet, cell) => frozen.sheets.find(s => s.name === sheet).cells[cell][0];
const closing = cell => Math.round(1000 * source("06_Closing", cell));
const close = {
  date: source("06_Closing","C6"), ev: closing("D15"), peg: closing("D30"),
  nwc: closing("D29"), buy: closing("D23"), seller: closing("C23"),
  debt: closing("D31"), fees: -closing("D20"), ebitda: closing("C10"),
  rq: source("01_Tracker", "E12"), tru: closing("E23")
};
if (close.buy !== result.baseline_buyer_cash_payment || close.seller !== result.seller_cash_payment ||
    close.ebitda !== result.historical_buyer_ebitda_unchanged || close.rq !== "OPEN") throw Error("Source and synthetic baseline do not agree");
const [poA,poB] = result.detail;
const wb = Workbook.create({ defaultFont: "Helvetica Neue" });
wb.calculationSettings = { mode: "autoNoTable", iterate: true, iterateCount: 100, iterateDelta: 0.001 };
const sh = wb.worksheets.add("Cutoff scenario");
const ref = wb.worksheets.add("Reference");
const navy="#233B50", accent="#00675C", quiet="#50647A", dark="#172538", green="#007540", input="#FFF2CC", blue="#164A94";
const money='#,##0;(#,##0);"-"';
const previewFile = resolve(out,"cutoff-preview.png");

function set(s, addr, val) { s.getRange(addr).values = [[val]]; }
function fx(s, addr, expression) { s.getRange(addr).formulas = [[expression]]; }
function style(s, addr, f, attrs) { Object.assign(s.getRange(addr).format, f); if (attrs) Object.assign(s.getRange(addr).format.font, attrs); }
function band(s,row,last,text) {
  set(s,"A"+row,"x"); style(s,"A"+row,{}, {color:"#B1C1CF",italic:true});
  set(s,"B"+row,text);
  style(s,"B"+row+":"+last+row,{fill:"#DFE9F0",rowHeight:19}, {color:navy,bold:true});
}
function titles(s,title,last,lastRow,widths) {
  s.showGridLines = false;
  s.printLayout = {orientation:"landscape", fitToPage:true, fitToWidth:1,fitToHeight:1};
  style(s,"A2:"+last+lastRow,{verticalAlignment:"center",rowHeight:14},{name:"Helvetica Neue",size:10,color:dark});
  for (const [k,width] of Object.entries(widths)) s.getRange(k+"2:"+k+lastRow).format.columnWidth=width;
  set(s,"B2",title); set(s,"B3",s.name);
  style(s,"B2:"+last+"2",{rowHeight:22,borders:{bottom:{style:"thin",color:"#91A7BB"}}},{size:14,bold:true,color:navy});
  style(s,"B3",{}, {color:quiet,italic:true});
}
function headers(s,row,columns) {
  s.getRange("B"+row).write([columns]);
  const end=String.fromCharCode(65+columns.length);
  style(s,"B"+row+":"+end+row,{fill:"#F2F2F2",horizontalAlignment:"center"}, {bold:true,color:navy});
}
function asText(s,addr,text){set(s,addr,text);style(s,addr,{}, {color:quiet});}
function statusRule(s,addr,formula){s.getRange(addr).conditionalFormats.addCustom(formula,{fill:"#FCE0D5",font:{color:"#8B2415",bold:true}});}

titles(sh,"NovaBite closing cutoff scenario","F",35,{A:2.83203125,B:32.5,C:23.5,D:21.5,E:20.5,F:19});
set(sh,"B5","Payment certificate");
fx(sh,"C5",'=IF(Reference!C15="OPEN","HOLD: RQ-05 OPEN","HOLD: synthetic only")');
style(sh,"C5",{horizontalAlignment:"center",fill:"#FBE7DB",rowHeight:20},{bold:true,color:"#862D1E"});
asText(sh,"D5","31 Jan 2026. Scenario evidence cannot close RQ-05.");
band(sh,6,"F","Scenario inputs");
set(sh,"B7","PO B scope");
set(sh,"B8","PO B GRNI treatment");
set(sh,"B9","Receipt support for all included POs");
set(sh,"B10","Scenario status");
const inputs = { C7:"Include", C8:"Already in baseline", C9:"Supported (simulation)" };
const options = { C7:["Include","Exclude"], C8:["Already in baseline","New at closing"], C9:["Supported (simulation)","Missing"] };
for (const [addr,val] of Object.entries(inputs)) {
  set(sh,addr,val);
  style(sh,addr,{fill:input,horizontalAlignment:"center"}, {color:blue,bold:true});
  sh.getRange(addr).dataValidation = { rule:{type:"list",values:options[addr]}, ignoreBlanks:true, errorAlert:{show:true,style:"stop",title:"Invalid scenario input",message:"Select a value from the dropdown."} };
}
asText(sh,"D7","Include or exclude the second purchase obligation.");
asText(sh,"D8","Ignored when PO B is excluded.");
asText(sh,"D9","Missing receipt support withholds the modeled settlement.");
fx(sh,"C10",'=IF(C9<>"Supported (simulation)","OPEN: missing GRN",IF(OR(AND(C7<>"Include",C7<>"Exclude"),AND(C7="Include",C8<>"Already in baseline",C8<>"New at closing")),"OPEN: check inputs","Ready (training)"))');
style(sh,"C10",{horizontalAlignment:"center"}, {bold:true,color:navy});
statusRule(sh,"C10",'=$C$10<>"Ready (training)"');

band(sh,11,"F","Inventory and goods received, not invoiced (VND M)");
headers(sh,13,["PO","Inventory restored","Closing GRNI","Already in base","Incremental GRNI"]);
set(sh,"B14","A"); set(sh,"B15","B"); set(sh,"B16","Total in scope");
const ready='$C$10="Ready (training)"';
const conditional=(x)=>'=IF('+ready+','+x+',"")';
fx(sh,"C14",conditional("Reference!C18")); fx(sh,"D14",conditional("Reference!D18")); fx(sh,"E14",conditional("Reference!E18"));
fx(sh,"C15",conditional('IF($C$7="Include",Reference!C19,0)')); fx(sh,"D15",conditional('IF($C$7="Include",Reference!D19,0)'));
fx(sh,"E15",conditional('IF(AND($C$7="Include",$C$8="Already in baseline"),Reference!E19,0)'));
for (const r of [14,15]) fx(sh,"F"+r,conditional("D"+r+"-E"+r));
for (const c of "CDEF") fx(sh,c+"16",conditional("SUM("+c+"14:"+c+"15)"));
style(sh,"C14:E15",{}, {color:green});
style(sh,"B16:F16",{fill:"#E9F2F6"}, {bold:true,color:navy});

band(sh,18,"F","Settlement under signed terms (VND M)");
headers(sh,19,["Metric","Fixed reference","Scenario estimate","Change vs reference",""]);
const summaries = [
  [20,"Signed enterprise value","Reference!C6"],
  [21,"Signed working-capital peg","Reference!C7"],
  [22,"Closing operating working capital","Reference!C8"],
  [23,"Cash payable to seller","Reference!C9"],
  [24,"Seller estimate","Reference!C10"],
  [25,"True-up vs seller estimate","Reference!C14"],
  [26,"Historical buyer EBITDA","Reference!C13"],
];
for (const [r,label,f] of summaries) { set(sh,"B"+r,label); fx(sh,"C"+r,"="+f); }
fx(sh,"D20","=C20"); fx(sh,"D21","=C21");
fx(sh,"D22",conditional("C22+C16-F16"));
fx(sh,"D23",conditional("D20-Reference!C11+D22-D21-Reference!C12"));
fx(sh,"D24","=C24");
fx(sh,"D25",conditional("D23-D24"));
fx(sh,"D26","=C26");
for (const r of [22,23,25]) fx(sh,"E"+r,conditional("D"+r+"-C"+r));
style(sh,"B23:E23",{fill:"#DDEFE9"}, {bold:true,color:accent});
style(sh,"B25:E25",{fill:"#DDEFE9"}, {bold:true,color:accent});
asText(sh,"F22","Operating NWC only.");
asText(sh,"F23","Training estimate only.");
asText(sh,"F26","No historical adjustment.");

band(sh,28,"F","Reconciliation (zero if tied)");
set(sh,"B30","Fixed reference bridge residual");
set(sh,"B31","Scenario price delta vs NWC");
set(sh,"B32","Incremental GRNI residual");
fx(sh,"C30","=ROUND(C23-(C20-Reference!C11+C22-C21-Reference!C12),2)");
fx(sh,"D31",conditional("ROUND(D23-C23-(C16-F16),2)"));
fx(sh,"D32",conditional("ROUND(F16-(D16-E16),2)"));
style(sh,"C30:D32",{horizontalAlignment:"right"});
sh.getRange("C30:D32").setNumberFormat('#,##0.00;(#,##0.00);0.00');
for (const key of ["C30","D31","D32"]) statusRule(sh,key,"=AND(COUNT("+key+")=1,ABS("+key+")>0.01)");
asText(sh,"B34","GRNI is the same supplier liability after invoicing. Do not deduct it twice.");
style(sh,"B34",{}, {italic:true});
for (const r of ["C14:F16","C20:E26"]) {
  sh.getRange(r).setNumberFormat(money);
  style(sh,r,{horizontalAlignment:"right"});
}

titles(ref,"Frozen closing references and purchase evidence","E",24,{A:2.83203125,B:35,C:24,D:23,E:24});
band(ref,5,"E","Signed terms and original workbook (VND M)");
const sourceRows=[
  [6,"Signed enterprise value",close.ev,"06_Closing!D15"],
  [7,"Signed working-capital peg",close.peg,"06_Closing!D30"],
  [8,"Buyer closing operating NWC",close.nwc,"06_Closing!D29"],
  [9,"Modeled buyer payable",close.buy,"06_Closing!D23"],
  [10,"Seller estimate",close.seller,"06_Closing!C23"],
  [11,"Buyer net debt (positive item)",close.debt,"06_Closing!D31"],
  [12,"Seller fees (positive item)",close.fees,"06_Closing!D20 (deduction sign reversed)"],
  [13,"Historical buyer EBITDA",close.ebitda,"06_Closing!C10"],
  [14,"Original modeled true-up",close.tru,"06_Closing!E23"],
  [15,"Open count and aging request",close.rq,"01_Tracker!E12"],
];
for (const [r,l,n,a] of sourceRows) { set(ref,"B"+r,l); set(ref,"C"+r,n); asText(ref,"D"+r,a); }
ref.getRange("C6:C14").setNumberFormat(money);
style(ref,"C6:C14",{horizontalAlignment:"right"});
band(ref,16,"E","Reference two-PO exercise (VND M)");
headers(ref,17,["Reference obligation","Inventory restored","Closing GRNI","Already in base"]);
for (const [r,p] of [[18,poA],[19,poB]]) {
  ref.getRange("B"+r+":E"+r).values = [[p.po_line_id,p.inventory_delta,p.purchase_liability.closing_grni,p.purchase_liability.baseline_grni_coverage]];
}
ref.getRange("C18:E19").setNumberFormat(money);
style(ref,"C18:E19",{horizontalAlignment:"right"});
asText(ref,"B21","Source XLSX SHA-256: "+frozen.sha256);
asText(ref,"B22","Case data: cutoff/synthetic_po_gl_batch_result.json, draft "+frozen.draftHead.slice(0,7)+".");
asText(ref,"B23","Both sources are synthetic; this workbook makes no payment certificate.");

await mkdir(out,{recursive:true});
wb.recalculate();
const required={ C5:"HOLD: RQ-05 OPEN", C10:"Ready (training)", D22:2150, D23:26150, D25:-300, C30:0, D31:0, D32:0 };
for (const [addr,exp] of Object.entries(required)) {
  const observed=sh.getRange(addr).values[0][0];
  if (observed!==exp) throw Error(addr+": "+observed+" (expected "+exp+")");
}
const errors=await wb.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!",options:{useRegex:true,maxResults:100}});
console.log(errors.ndjson);
const png=await wb.render({sheetName:sh.name,range:"A1:F35",scale:1.35,format:"png"});
await writeFile(previewFile,new Uint8Array(await png.arrayBuffer()));
const refPng=await wb.render({sheetName:ref.name,range:"A1:E24",scale:1.2,format:"png"});
await writeFile(resolve(out,"reference-preview.png"),new Uint8Array(await refPng.arrayBuffer()));
const file=await SpreadsheetFile.exportXlsx(wb);
const xlsx=resolve(out,"NovaBite_Cutoff_Scenario.xlsx");
await file.save(xlsx);
console.log(createHash("sha256").update(await readFile(xlsx)).digest("hex")+"  "+xlsx);
