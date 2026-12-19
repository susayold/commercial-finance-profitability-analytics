#!/usr/bin/env node
// Recalculate only; never writes the release workbook. Requires Node and optional @oai/artifact-tool.
// Usage: node recalc_vietnova_cap_action.mjs [workbook.xlsx] [--legacy]
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
const args=process.argv.slice(2), legacy=args.includes("--legacy");
const fileArgs=args.filter(x=>x!=="--legacy");
assert(fileArgs.length<=1 && fileArgs.every(x=>!x.startsWith("--")));
const path=resolve(fileArgs[0]??"site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const h=async()=>createHash("sha256").update(await readFile(path)).digest("hex");
const sha=await h();
assert.equal(sha, legacy ? "2abced932ff937974f15118b2843f22f94a1c8afc6e6edd87d473b436cd6044b" : "41c2eb434c151f5bf03ca66cd3730a42ad4f4c36a193695e2955e86519fa14a8");
const rp=process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const {FileBlob,SpreadsheetFile}=rp
 ? await import(createRequire(resolve(rp,"_resolve.cjs")).resolve("@oai/artifact-tool"))
 : await import("@oai/artifact-tool");
const w=await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const q="CFO View", fin="Finance", f="Finance Input", ctr="Control";
const cell=(s,a)=>w.worksheets.getItem(s).getRange(a), get=(s,a)=>cell(s,a).values[0][0];
const put=(s,a,x)=>{cell(s,a).values=[[x]];};
assert.equal(get(ctr,"C5"),"Base");assert.equal(get(ctr,"C6"),3);
const exact={g:get(f,"G17"),h:get(f,"H21"),i:get(f,"I49"),j:get(f,"J49"),sJul:get(ctr,"J16"),sSep:get(ctr,"L16")};
function reset(){for(const [a,k] of [["G17","g"],["H21","h"],["I49","i"],["J49","j"]])put(f,a,exact[k]);put(ctr,"J16",exact.sJul);put(ctr,"L16",exact.sSep);}
function stress(june,july){put(f,"G17",42);put(f,"H21",30);put(f,"I49",june);put(f,"J49",july);}
const operations=[
 ()=>{},()=>stress(22,10),()=>stress(10,5),
 ()=>{stress(22,10);put(ctr,"L16",null);},
 ()=>{stress(22,10);put(ctr,"J16",null);},
 ()=>{stress(10,5);put(ctr,"J16",null);},
 ()=>stress(22,null),()=>{stress(22,22);w.recalculate();put(f,"J49",get(fin,"J37"));}
];
const expected=[
  {
    "n": "clean",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "readiness": "OK",
    "cash": 0,
    "cashFirst": "Không thiếu",
    "over": "Không phát hiện vượt",
    "postedJuly": 15.846439040900222,
    "repay": 0,
    "after": "Dự phóng không xuống dưới ngưỡng tiền mặt."
  },
  {
    "n": "cap-only",
    "action": "Hoàn thiện dữ liệu để xác nhận dòng tiền.",
    "readiness": "OK",
    "cash": "n.a.",
    "cashFirst": "Chưa đủ dữ liệu",
    "over": "07/2027: 2.8 triệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Xác nhận hạn mức quay vòng và phương án xử lý."
  },
  {
    "n": "both-known",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "readiness": "OK",
    "cash": "≥ 2.8",
    "cashFirst": 46539,
    "over": "07/2027: 5.0 triệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ."
  },
  {
    "n": "cap-plus-unrelated-Sep-missing",
    "action": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "readiness": "Kiểm tra hệ số tháng dự phóng",
    "cash": "n.a.",
    "cashFirst": "Chưa đủ dữ liệu",
    "over": "07/2027: 2.8 triệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Cập nhật đầu vào trên Control trước khi dùng dự phóng."
  },
  {
    "n": "cap-plus-July-price-missing",
    "action": "Cập nhật đầu vào trên Control trước khi dùng dự phóng.",
    "readiness": "Kiểm tra hệ số tháng dự phóng",
    "cash": "n.a.",
    "cashFirst": "Chưa đủ dữ liệu",
    "over": "07/2027: 2.8 triệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Cập nhật đầu vào trên Control trước khi dùng dự phóng."
  },
  {
    "n": "cash-gap-plus-Jul-missing",
    "action": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ.",
    "readiness": "Kiểm tra hệ số tháng dự phóng",
    "cash": "≥ 2.8",
    "cashFirst": 46539,
    "over": "07/2027: 5.0 triệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Xem tháng thiếu đầu tiên và chốt phương án tài trợ."
  },
  {
    "n": "active-July-cap-blank",
    "action": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu.",
    "readiness": "Kiểm tra Finance Input",
    "cash": "n.a.",
    "cashFirst": "Chưa đủ dữ liệu",
    "over": "Chưa đủ dữ liệu",
    "postedJuly": "",
    "repay": 0,
    "after": "Kiểm tra Finance Input ở kỳ thiếu dữ liệu."
  },
  {
    "n": "valid-equality",
    "action": "Dự phóng không xuống dưới ngưỡng tiền mặt.",
    "readiness": "OK",
    "cash": 0,
    "cashFirst": "Không thiếu",
    "over": "Không phát hiện vượt",
    "postedJuly": 24.276122361330327,
    "repay": 0,
    "after": "Dự phóng không xuống dưới ngưỡng tiền mặt."
  }
];
const output=[];
for(const [i,fixture] of expected.entries()){
 reset();operations[i]();w.recalculate();
 const actual={action:get(q,"B17"),readiness:get(q,"C7"),cash:get(q,"D16"),cashFirst:get(q,"G16"),over:get(q,"M16"),postedJuly:get(fin,"J45"),repay:get(fin,"J40")};
 for(const [k,v] of Object.entries(actual)){
   let e=k==="action"&&!legacy?fixture.after:fixture[k];
   if(!legacy&&fixture.n==="active-July-cap-blank"){
     if(k==="action") e="Kiểm tra hạn mức từng tháng của kịch bản trên Finance Input.";
     if(k==="readiness") e="Kiểm tra hạn mức quay vòng";
   }
   if(typeof e==="number")assert(typeof v==="number"&&Math.abs(e-v)<=.000001,fixture.n+"/"+k+": "+v);
   else assert.equal(v,e,fixture.n+"/"+k);
 }
 output.push({case:fixture.n,action:actual.action,readiness:actual.readiness,cap:actual.over,cash:actual.cash});
}
reset();w.recalculate();
assert.equal(get(q,"B17"),expected[0].action);
assert.equal(await h(),sha);
console.log(JSON.stringify({sha,legacy,passed:output.length,output},null,2));
