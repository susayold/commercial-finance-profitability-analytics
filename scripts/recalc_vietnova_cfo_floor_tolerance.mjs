import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
// Recalculate the release workbook in memory: CFO alert tolerance without changing Finance.
const p=process.argv[2]??"site/public/downloads/VietNova_FPA_Excel_v2.xlsx";
const hash=async()=>createHash("sha256").update(await readFile(p)).digest("hex");
const sha=await hash();assert.equal(sha,"617b625703835840dccfde93406c810fe454a0b017f34cde2852cd162c440097");
const rp=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const {SpreadsheetFile,FileBlob}=rp
 ? await import(createRequire(resolve(rp,"_r.cjs")).resolve("@oai/artifact-tool"))
 : await import("@oai/artifact-tool");
const w=await SpreadsheetFile.importXlsx(await FileBlob.load(p));
const q="CFO View",f="Finance Input",fin="Finance",ct="Control";
const cell=(s,a)=>w.worksheets.getItem(s).getRange(a), get=(s,a)=>cell(s,a).values[0][0];
const put=(s,a,n)=>{cell(s,a).values=[[n]];};
for(let r=41;r<=52;r++){
 const a="J"+r;
 assert.equal(cell(q,a).formulas[0][0],'=IF(AND(COUNT(H'+r+')=1,OR(H'+r+'>0.000001,AND(H'+r+'>0,COUNT(F'+r+')=0))),"GAP","")');
}
const recalc=()=>w.recalculate();
const raw={};for(const p of ["G17","H21","I49","I53","J49","J17"])raw[p]=get(f,p);
function reset(){for(const [a,n] of Object.entries(raw))put(f,a,n);}
function stress(){put(f,"G17",42);put(f,"H21",30);}
const small=v=>put(f,"I49",need-v/1e6);
const Q=a=>get(q,a),F=a=>get(fin,a),jun=get(ct,"I7"),jul=get(ct,"J7");
const normal="Dự phóng không xuống dưới ngưỡng tiền mặt.",fund="Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",cap="Xác nhận hạn mức quay vòng và phương án xử lý.";
const snapshots=[];const golden=[
  {
    "name": "base",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "first": "Không thiếu",
    "gap": 0,
    "cap": "Không phát hiện vượt",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": 12,
    "rawJune": 12,
    "financeJune": "Đủ tiền",
    "financeJul": 0
  },
  {
    "name": "0.5 VND thin buffer",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "first": "Không thiếu",
    "gap": 5.000000005139782e-7,
    "cap": "Không phát hiện vượt",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": 11.9999995,
    "rawJune": 11.9999995,
    "financeJune": "Đủ tiền",
    "financeJul": 0
  },
  {
    "name": "1 VND inclusive tolerance",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "first": "Không thiếu",
    "gap": 9.999999992515995e-7,
    "cap": "Không phát hiện vượt",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": 11.999999,
    "rawJune": 11.999999,
    "financeJune": "Đủ tiền",
    "financeJul": 0
  },
  {
    "name": "1.5 VND confirmed threshold",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "first": 46539,
    "gap": 0.0000014999999997655777,
    "cap": "Không phát hiện vượt",
    "flagJun": "GAP",
    "flagJul": "",
    "releasedJune": 11.9999985,
    "rawJune": 11.9999985,
    "financeJune": "Bổ sung nguồn bù",
    "financeJul": 0
  },
  {
    "name": "0.1 VND ahead of verified July cap",
    "action": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "first": "Chưa đủ dữ liệu",
    "gap": "n.a.",
    "cap": "07/2027: 2.8 triệu",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": 11.9999999,
    "rawJune": 11.9999999,
    "financeJune": "Đủ tiền",
    "financeJul": ""
  },
  {
    "name": "0.1 VND ahead of true July cash gap",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "first": 46569,
    "gap": 10.31978731536903,
    "cap": "Không phát hiện vượt",
    "flagJun": "",
    "flagJul": "GAP",
    "releasedJune": 11.9999999,
    "rawJune": 11.9999999,
    "financeJune": "Đủ tiền",
    "financeJul": 10.31978731536903
  },
  {
    "name": "raw-negative with floor 0",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "first": 46539,
    "gap": "≥ 0.0",
    "cap": "Chưa đủ dữ liệu",
    "flagJun": "GAP",
    "flagJul": "",
    "releasedJune": "",
    "rawJune": -9.999999994736442e-8,
    "financeJune": "Chưa có nguồn bù",
    "financeJul": ""
  },
  {
    "name": "missing April DSO, not zero",
    "action": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu.",
    "first": "Chưa đủ dữ liệu",
    "gap": "n.a.",
    "cap": "Chưa đủ dữ liệu",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": "",
    "rawJune": 12,
    "financeJune": "Kiểm tra dữ liệu",
    "financeJul": ""
  },
  {
    "name": "genuine June zero cash, zero floor",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "first": "Không thiếu",
    "gap": 0,
    "cap": "Không phát hiện vượt",
    "flagJun": "",
    "flagJul": "",
    "releasedJune": 0,
    "rawJune": 0,
    "financeJune": "Đủ tiền",
    "financeJul": 0
  },
  {
    "name": "true June gap still ahead of July limit",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "first": 46539,
    "gap": "≥ 2.8",
    "cap": "07/2027: 5.0 triệu",
    "flagJun": "GAP",
    "flagJul": "",
    "releasedJune": 9.161605374193549,
    "rawJune": 9.161605374193549,
    "financeJune": "Bổ sung nguồn bù",
    "financeJul": ""
  }
];
function state(){return{action:Q("B17"),first:Q("G16"),gap:Q("D16"),cap:Q("M16"),flagJun:Q("J46"),flagJul:Q("J47"),releasedJune:F("I45"),rawJune:F("I44"),financeJune:F("I48"),financeJul:F("J47") };}
reset();stress();recalc();const need=F("I43"),pre=F("I41");assert(need>12&&pre<0);
const cases=[
 ["base",()=>{},s=>{assert.equal(s.action,normal);assert.equal(s.first,"Không thiếu");}],
 ["0.5 VND thin buffer",()=>{stress();small(.5);},(s,b)=>{assert.equal(b.first,jun);assert.equal(b.action,fund);assert.equal(s.action,normal);assert.equal(s.first,"Không thiếu");assert.equal(s.financeJune,"Đủ tiền");}],
 ["1 VND inclusive tolerance",()=>{stress();small(1);},(s,b)=>{assert.equal(b.flagJun,"GAP");assert.equal(s.flagJun,"");assert.equal(s.action,normal);}],
 ["1.5 VND confirmed threshold",()=>{stress();small(1.5);},(s)=>{assert.equal(s.flagJun,"GAP");assert.equal(s.financeJune,"Bổ sung nguồn bù");assert.equal(s.action,fund);}],
 ["0.1 VND ahead of verified July cap",()=>{stress();small(.1);put(f,"J49",10);},(s,b)=>{assert.equal(b.action,fund);assert.equal(s.action,cap);assert.equal(s.first,"Chưa đủ dữ liệu");assert.match(s.cap,/07\/2027: 2[.,]8 triệu/);}],
 ["0.1 VND ahead of true July cash gap",()=>{stress();small(.1);put(f,"J49",need);put(f,"J17",42);},(s,b)=>{assert.equal(b.first,jun);assert.equal(s.first,jul);assert.equal(s.action,fund);assert(s.financeJul>10);}],
 ["raw-negative with floor 0",()=>{stress();put(f,"I53",0);put(f,"I49",-pre-.1/1e6);},s=>{assert.equal(s.releasedJune,"");assert(s.rawJune<0);assert.equal(s.financeJune,"Chưa có nguồn bù");assert.equal(s.flagJun,"GAP");assert.equal(s.first,jun);assert.equal(s.action,fund);}],
 ["missing April DSO, not zero",()=>{stress();put(f,"G17",null);},s=>{assert.equal(s.flagJun,"");assert.equal(s.first,"Chưa đủ dữ liệu");assert.equal(s.gap,"n.a.");}],
 ["genuine June zero cash, zero floor",()=>{stress();put(f,"I53",0);put(f,"I49",-pre);},s=>{assert.equal(s.releasedJune,0);assert.equal(s.rawJune,0);assert.equal(s.flagJun,"");assert.equal(s.action,normal);}],
 ["true June gap still ahead of July limit",()=>{stress();put(f,"I49",10);put(f,"J49",5);},s=>{assert.equal(s.first,jun);assert.equal(s.action,fund);assert.equal(s.gap,"≥ 2.8");assert.match(s.cap,/07\/2027: 5[.,]0 triệu/);}]
];
for(const [i,[caseName,setup]] of cases.entries()){
 reset();setup();recalc();
 const a=state();const g=golden[i];
 assert.equal(caseName,g.name);
 for(const [key,v] of Object.entries(a)){
  const expected=g[key];
  if(typeof expected==="number")assert(typeof v==="number"&&Math.abs(expected-v)<1e-9,caseName+"/"+key+": "+v);
  else assert.equal(v,expected,caseName+"/"+key);
 }
 snapshots.push({caseName,first:a.first,action:a.action,cap:a.cap,flagJun:a.flagJun,flagJul:a.flagJul,rawJune:a.rawJune});
}
reset();recalc();
assert.equal(await hash(),sha);
console.log(JSON.stringify({status:"PASS",sha,passed:snapshots.length,snapshots},null,2));
