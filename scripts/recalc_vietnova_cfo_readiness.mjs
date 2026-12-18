#!/usr/bin/env node
// Recalculate three treasury-display regressions on the VietNova FY2027 demo.
// Usage: node recalc_vietnova_cfo_readiness.mjs [workbook.xlsx] [--legacy]
// Default: the workbook in the checkout; three CFO display assertions must pass.
// --legacy: reproduce the three display issues on the original, digest-pinned workbook.
// Requires @oai/artifact-tool or CODEX_PRIMARY_RUNTIME_NODE_MODULES; saves nothing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const legacy = args.includes("--legacy");
const paths=args.filter(x=>x!=="--legacy");
assert(paths.length<=1 && paths.every(x=>!x.startsWith("--")),
  "Usage: node recalc_vietnova_cfo_readiness.mjs [workbook.xlsx] [--legacy]");
const path=resolve(paths[0] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const hash = async () => createHash("sha256").update(await readFile(path)).digest("hex");
const sha=await hash();
if(legacy)assert.equal(sha,"53db8eab3d2c79a38956a08457be823dcaa04789a2be83589e9626b1ceed743b");
const rp = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const sdk = rp ? await import(createRequire(resolve(rp,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const cfo = "CFO View", fin = "Finance", fi = "Finance Input", ctrl = "Control";
const close = (x,y,msg) => {
  assert.equal(typeof x,"number",msg);
  assert(Math.abs(x-y)<=1e-6,msg+": "+x+" not "+y);
};
const lowerValue = x => {
  const m = typeof x==="string" && x.trim().match(/^(?:≥|>=|ít nhất)\s*(\d+(?:[,.]\d+)?)/i);
  return m ? Number(m[1].replace(",",".")) : NaN;
};
async function run() {
  const w = await sdk.SpreadsheetFile.importXlsx(await sdk.FileBlob.load(path));
  const cell = (s,a) => w.worksheets.getItem(s).getRange(a);
  const val = (s,a) => cell(s,a).values[0][0];
  const set = (s,a,n) => {cell(s,a).values=[[n]];};
  const cash = (a,n) => close(val(fin,a),n,fin+"!"+a);
  const cashBlank = a => assert.notEqual(typeof val(fin,a),"number",fin+"!"+a);
  const checks = n => assert.equal(cell("Checks","D17:O17").values[0].filter(x=>x==="Khớp").length,n);
  const setStress = (dio,cap) => {set(fi,"G17",42);set(fi,"H21",dio);set(fi,"I49",cap);};
  const undo = () => {set(fi,"G17",28);set(fi,"H21",25);set(fi,"I49",22);};
  w.recalculate();checks(12);cash("I43",4.34757742150538);cash("O45",32.579295004888);
  assert.equal(val(ctrl,"C5"),"Base");assert.equal(val(ctrl,"C6"),3);
  const out=[];
  setStress(30.01,0);w.recalculate();
  cash("I43",0);cashBlank("I45");cash("I47",12.855376);checks(5);
  const actual=val(fin,"I47"),shown=val(cfo,"D16"),lo=lowerValue(shown);
  assert.equal(val(cfo,"G16"),val(ctrl,"I7"),"June must remain the first confirmed floor breach");
  out.push({test:"S1 conservative positive lower bound",actual,shown,pass:lo>0&&lo<=actual+1e-8&&actual-lo<.101});
  undo();
  const july = val(ctrl,"J16");
  setStress(30,10);set(ctrl,"J16",null);w.recalculate();
  cash("I43",10);cash("I45",9.16160537419355);cash("I47",2.83839462580645);
  assert.equal(val("Commercial","J33"),"CHECK INPUT");cashBlank("J45");checks(6);
  const floor=val(cfo,"D16"),date=val(cfo,"G16"),action=val(cfo,"B17"),readiness=val(cfo,"C7");
  const gov=val(fin,"I47");const lbl=lowerValue(floor);
  assert.equal(date,val(ctrl,"I7"),"June must remain first confirmed floor breach");
  assert(lbl>0&&lbl<=gov+1e-8,"June known gap lost or rounded up");
  out.push({test:"S2 preserve known June action while July inputs missing",floor,date,action,readiness,
    pass:/thiếu|ngưỡng|tài trợ|nguồn bù/i.test(String(action))&&readiness!=="OK"});
  set(ctrl,"J16",july);undo();
  const received=val(fi,"G58");
  set(ctrl,"C6",4);set(fi,"G58",null);w.recalculate();
  assert.equal(val(fi,"G70"),false);assert.equal(val(fin,"G82"),false);
  cashBlank("G45");cashBlank("G61");checks(3);assert.equal(val(cfo,"B16"),"n.a.");
  const banner=val(cfo,"C7"),cutoff=val(cfo,"F5"),label=val(cfo,"E5");
  out.push({test:"S3 requested April close with missing actual receipts",banner,cutoff,label,
    pass:banner!=="OK"&&/actual|chốt|tháng|tài chính|thiếu|finance input/i.test(String(banner))&&
      (cutoff!==4||/khai báo|dự kiến|yêu cầu/i.test(String(label)))});
  set(fi,"G58",received);set(ctrl,"C6",3);
  w.recalculate();checks(12);cash("O45",32.579295004888);
  return out;
}
const tests=await run();
assert.equal(await hash(),sha,"The on-disk workbook must not be modified");
console.log(JSON.stringify({sha256:sha,mode:legacy?"legacy":"release",tests},null,2));
assert.deepEqual(tests.map(x=>x.pass),legacy?[false,false,false]:[true,true,true],
  legacy?"Pinned original should reproduce the three known display issues":"CFO display regression");
