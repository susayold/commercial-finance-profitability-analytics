import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
// Recalculate the CFO selected-cap readiness regression. Never save the workbook.
// Usage: node recalc_vietnova_cap_input_readiness.mjs [workbook.xlsx] [--legacy]
const args=process.argv.slice(2), legacy=args.includes("--legacy"), paths=args.filter(a=>a!=="--legacy");
assert(paths.length<=1&&paths.every(a=>!a.startsWith("--")));
const p=paths[0]??"site/public/downloads/VietNova_FPA_Excel_v2.xlsx";
const hash=async()=>createHash("sha256").update(await readFile(p)).digest("hex");
const sha=await hash();assert.equal(sha,legacy?"10195f7a6503ef91b9c892d93f2f649fb0ce3271e13822433581e0cc985321db":"b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e");
const rp=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const {SpreadsheetFile,FileBlob}=rp
 ? await import(createRequire(resolve(rp,"_r.cjs")).resolve("@oai/artifact-tool"))
 : await import("@oai/artifact-tool");
const w=await SpreadsheetFile.importXlsx(await FileBlob.load(p));
const q="CFO View", f="Finance Input", fin="Finance", ct="Control";
const cell=(s,a)=>w.worksheets.getItem(s).getRange(a), get=(s,a)=>cell(s,a).values[0][0];
const put=(s,a,n)=>{cell(s,a).values=[[n]];};
const capWarn="Kiểm tra hạn mức quay vòng";
const fund="Xem tháng thiếu đầu tiên và chốt phương án tài trợ.";
const capAction="Xác nhận hạn mức quay vòng và phương án xử lý.";
const capFix="Kiểm tra hạn mức từng tháng của kịch bản trên Finance Input.";
const ctrlFix="Cập nhật đầu vào trên Control trước khi dùng dự phóng.";
const finFix="Kiểm tra Finance Input ở kỳ thiếu dữ liệu.";
const clean="Dự phóng không xuống dưới ngưỡng tiền mặt.";
const recalc=()=>w.recalculate(), c=a=>get(q,a), F=a=>get(fin,a);
const capturedAddresses={ [ct]:["C5","C6","J16"],[f]:["D49","D51","G17","H21","I49","J49","J50","J51","L49","G58","C76","C84"] };
const originalInput=Object.fromEntries(Object.entries(capturedAddresses).map(([s,aa])=>[s,Object.fromEntries(aa.map(a=>[a,get(s,a)]))]));
function reset(){for(const [s,m] of Object.entries(originalInput))for(const [a,x] of Object.entries(m))put(s,a,x);}
const stress=(jun,jul)=>{put(f,"G17",42);put(f,"H21",30);put(f,"I49",jun);put(f,"J49",jul);};
const openJan=()=>{put(ct,"C6",0);put(f,"C84",12);put(f,"C76",originalInput[f].C76+12);put(f,"D49",10);};
const blank=x=>assert(x===""||x===null,"Expected blank; got "+x);
const close=(x,n)=>assert(typeof x==="number"&&Math.abs(x-n)<.000001,String(x)+" vs "+n);
const record=()=>({banner:c("C7"),action:c("B17"),cap:c("M16"),cash:c("D16"),first:c("G16"),
 julyLimit:c("N47"),julyExcess:c("O47"),julyPaydown:F("J40"),julyReleased:F("J45"),
 fin:[37,40,43,44,45,46,47,48,61,82,85,86].map(r=>cell(fin,"D"+r+":O"+r).values[0]),
 signals:[15,16,17,41,42,43,46,47,49,52].flatMap(r=>["D","G","J","M","N","O"].map(a=>c(a+r)))});
const cases=[
 ["clean Base",()=>{},(a)=>{assert.equal(a.banner,"OK");assert.equal(a.action,clean);}],
 ["negative selected July Base cap",()=>put(f,"J49",-1),(a,b)=>{assert.equal(b.banner,"OK");assert.equal(a.banner,capWarn);assert.equal(a.action,capFix);blank(a.julyLimit);blank(a.julyExcess);}],
 ["blank selected July Base cap",()=>put(f,"J49",null),(a,b)=>{assert.equal(b.banner,"Kiểm tra Finance Input");assert.equal(a.banner,capWarn);assert.equal(a.action,capFix);blank(a.julyLimit);}],
 ["genuine zero selected July cap",()=>put(f,"J49",0),(a)=>{assert.equal(a.banner,"OK");close(a.julyLimit,0);assert(a.julyExcess>0);assert.equal(a.action,capAction);}],
 ["inactive negative ignored",()=>put(f,"J50",-1),(a)=>{assert.equal(a.banner,"OK");assert.equal(a.action,clean);close(a.julyLimit,22);}],
 ["closed-month negative ignored",()=>put(f,"D49",-1),(a)=>{assert.equal(a.banner,"OK");assert.equal(a.action,clean);blank(c("N41"));}],
 ["negative selected Upside cap",()=>{put(ct,"C5","Upside");put(f,"J50",-1);},(a)=>{assert.equal(a.banner,capWarn);assert.equal(a.action,capFix);blank(a.julyLimit);}],
 ["negative selected Downside cap, earlier funding signal",()=>{put(ct,"C5","Downside");put(f,"J51",-1);},(a)=>{assert.equal(a.banner,capWarn);assert.equal(a.action,fund);blank(a.julyLimit);assert.equal(a.first,get(ct,"H7"));}],
 ["wildcard Base invalid despite legacy ready",()=>{openJan();put(ct,"C5","Bas*");},(a,b)=>{assert.equal(b.banner,"OK");assert.equal(a.banner,"Kịch bản không hợp lệ");assert.equal(a.action,ctrlFix);assert.equal(c("M41"),"Chưa rõ");}],
 ["wildcard Upside invalid despite legacy ready",()=>put(ct,"C5","Up?ide"),(a)=>{assert.equal(a.banner,"Kịch bản không hợp lệ");assert.equal(a.action,ctrlFix);}],
 ["later cap invalid, June funding preserved",()=>{stress(10,22);put(f,"L49",-1);},(a)=>{assert.equal(a.banner,capWarn);assert.equal(a.action,fund);assert.equal(a.first,get(ct,"I7"));}],
 ["later cap invalid, July cap action preserved",()=>{stress(22,10);put(f,"L49",-1);},(a)=>{assert.equal(a.banner,capWarn);assert.equal(a.action,capAction);assert.match(a.cap,/07\/2027: 2[.,]8 triệu/);}],
 ["later cap invalid, both confirmed survive",()=>{stress(10,5);put(f,"L49",null);},(a)=>{assert.equal(a.banner,capWarn);assert.equal(a.action,fund);assert.match(a.cap,/07\/2027: 5[.,]0 triệu/);}],
 ["prior debt provisional, cap still typed and valid",()=>stress(.5,0),(a)=>{assert.equal(a.banner,"OK");assert.equal(a.action,fund);close(a.julyLimit,0);blank(a.julyExcess);}],
 ["April actual receipts still generic Finance readiness",()=>{put(ct,"C6",4);put(f,"G58",null);},(a)=>{assert.equal(a.banner,"Kiểm tra Finance Input");assert.equal(a.action,finFix);}],
 ["independent Control warning remains",()=>{stress(22,10);put(ct,"J16",null);},(a)=>{assert.equal(a.banner,"Kiểm tra hệ số tháng dự phóng");assert.equal(a.action,ctrlFix);assert.match(a.cap,/07\/2027: 2[.,]8 triệu/);}],
 ["January forecast valid cap",()=>openJan(),(a)=>{assert.equal(a.banner,"OK");assert.equal(a.action,capAction);assert.match(a.cap,/01\/2027: 2[.,]0 triệu/);}],
 ["all months closed skip facility assumptions",()=>{put(ct,"C6",12);put(f,"J49",-1);},(a)=>{assert.notEqual(a.banner,capWarn);assert.notEqual(a.action,capFix);}]
];
const gold=[
  {
    "name": "clean Base",
    "before": "OK",
    "after": "OK",
    "previousAction": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "cap": "Không phát hiện vượt",
    "cash": 0
  },
  {
    "name": "negative selected July Base cap",
    "before": "OK",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Hoàn thiện dữ liệu để xác nhận dòng tiền.",
    "action": "Kiểm tra hạn mức từng tháng của kịch bản trên Finance Input.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "blank selected July Base cap",
    "before": "Kiểm tra Finance Input",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu.",
    "action": "Kiểm tra hạn mức từng tháng của kịch bản trên Finance Input.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "genuine zero selected July cap",
    "before": "OK",
    "after": "OK",
    "previousAction": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "action": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "cap": "07/2027: 4.3 triệu",
    "cash": "n.a."
  },
  {
    "name": "inactive negative ignored",
    "before": "OK",
    "after": "OK",
    "previousAction": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "cap": "Không phát hiện vượt",
    "cash": 0
  },
  {
    "name": "closed-month negative ignored",
    "before": "OK",
    "after": "OK",
    "previousAction": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "cap": "Không phát hiện vượt",
    "cash": 0
  },
  {
    "name": "negative selected Upside cap",
    "before": "OK",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Hoàn thiện dữ liệu để xác nhận dòng tiền.",
    "action": "Kiểm tra hạn mức từng tháng của kịch bản trên Finance Input.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "negative selected Downside cap, earlier funding signal",
    "before": "OK",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "≥ 55.8"
  },
  {
    "name": "wildcard Base invalid despite legacy ready",
    "before": "OK",
    "after": "Kịch bản không hợp lệ",
    "previousAction": "Hoàn thiện dữ liệu để xác nhận dòng tiền.",
    "action": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "wildcard Upside invalid despite legacy ready",
    "before": "OK",
    "after": "Kịch bản không hợp lệ",
    "previousAction": "Hoàn thiện dữ liệu để xác nhận dòng tiền.",
    "action": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "later cap invalid, June funding preserved",
    "before": "OK",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "≥ 2.8"
  },
  {
    "name": "later cap invalid, July cap action preserved",
    "before": "OK",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "action": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "cap": "07/2027: 2.8 triệu",
    "cash": "n.a."
  },
  {
    "name": "later cap invalid, both confirmed survive",
    "before": "Kiểm tra Finance Input",
    "after": "Kiểm tra hạn mức quay vòng",
    "previousAction": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "cap": "07/2027: 5.0 triệu",
    "cash": "≥ 2.8"
  },
  {
    "name": "prior debt provisional, cap still typed and valid",
    "before": "OK",
    "after": "OK",
    "previousAction": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "≥ 12.3"
  },
  {
    "name": "April actual receipts still generic Finance readiness",
    "before": "Kiểm tra Finance Input",
    "after": "Kiểm tra Finance Input",
    "previousAction": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu.",
    "action": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu.",
    "cap": "Chưa đủ dữ liệu",
    "cash": "n.a."
  },
  {
    "name": "independent Control warning remains",
    "before": "Kiểm tra hệ số tháng dự phóng",
    "after": "Kiểm tra hệ số tháng dự phóng",
    "previousAction": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "action": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "cap": "07/2027: 2.8 triệu",
    "cash": "n.a."
  },
  {
    "name": "January forecast valid cap",
    "before": "OK",
    "after": "OK",
    "previousAction": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "action": "Xác nhận hạn mức quay vòng và phương án xử lý.",
    "cap": "01/2027: 2.0 triệu",
    "cash": "n.a."
  },
  {
    "name": "all months closed skip facility assumptions",
    "before": "Kiểm tra Sales Input",
    "after": "Kiểm tra Sales Input",
    "previousAction": "Mở Commercial để tìm kỳ lỗi, rồi sửa Sales Input.",
    "action": "Mở Commercial để tìm kỳ lỗi, rồi sửa Sales Input.",
    "cap": "Không có kỳ dự phóng",
    "cash": "n.a."
  }
];
const results=[];
for(const [i,[name,make,verify]] of cases.entries()){
 reset();make();recalc();const a=record(),g=gold[i];
 assert.equal(name,g.name);
 assert.equal(a.banner,legacy?g.before:g.after,name+" readiness");
 assert.equal(a.action,legacy?g.previousAction:g.action,name+" action");
 assert.equal(a.cap,g.cap,name+" cap signal");
 if(typeof g.cash==="number")close(a.cash,g.cash);else assert.equal(a.cash,g.cash,name+" cash signal");
 if(!legacy) verify(a,{banner:g.before});
 results.push({name,banner:a.banner,action:a.action,cap:a.cap,cash:a.cash});
}
reset();recalc();assert.equal(c("C7"),"OK");assert.equal(c("B17"),clean);
assert.equal(await hash(),sha);
console.log(JSON.stringify({status:"PASS",sha,legacy,count:results.length,results},null,2));
