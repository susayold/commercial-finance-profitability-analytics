#!/usr/bin/env node
// Optional check of the Actual cutoff lifecycle. Uses the preloaded April fixture; saves nothing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const path = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const pin = "f3e13ab853b7cfa24c3131da5328f2f2374bed17047d696286a280ce083e0e65";
const hash = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await hash(), pin, "Workbook differs from the pinned FY2027 release");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime, "_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));

const control = "Control", input = "Finance Input", finance = "Finance", cfo = "CFO View";
const rg = (s,a) => w.worksheets.getItem(s).getRange(a);
const val = (s,a) => rg(s,a).values[0][0];
const put = (s,a,v) => { rg(s,a).values = [[v]]; };
const f = a => val(finance,a), out = a => val(cfo,a);
const verified = () => rg("Checks","D17:O17").values[0].filter(x=>x==="Khớp").length;
const near = (got,want,label) => assert(typeof got==="number" && Math.abs(got-want)<=1e-6,
  label+": "+got+" vs "+want);
const blank = x => x==="" || x===null;
const janMar = () => [..."DEF"].flatMap(c=>[10,15,23,24,45,61].map(r=>f(c+r)));
const events = [];
const capture = state => events.push({state, cutoff:val(control,"C6"), actualInputReady:val(input,"G70"),
  financeReady:f("G82"), period:f("G8"), aprilCash:f("G45"), decemberCash:f("O45"), verifiedMonths:verified()});

w.recalculate();
assert.equal(val(control,"C5"),"Base");
assert.equal(val(control,"C6"),3);
assert.equal(verified(),12);
const receipt = val(input,"G58");
near(receipt,40,"Pinned preloaded April actual receipts");
const history = janMar();
const keepHistory = () => janMar().forEach((x,i)=>near(x,history[i],"Jan–Mar Actual changed"));
const forecast = () => {
  assert.equal(f("G8"),"Dự phóng");
  assert.equal(val(input,"G71"),true);
  assert.equal(f("G82"),true);
  assert.equal(out("C7"),"OK");
  assert.equal(verified(),12);
  near(f("G10"),86.604711,"April forecast net sales");
  near(f("G45"),47.70790713333334,"April forecast cash must return");
  near(f("O45"),32.579295004888,"December forecast cash must return");
  keepHistory();
};
const pending = () => {
  assert.equal(val(input,"G70"),false);
  assert.equal(f("G82"),false);
  assert.equal(f("G8"),"Actual mô phỏng");
  near(f("G10"),93.990088,"April booked sales survive incomplete cash input");
  assert.equal(out("C7"),"Kiểm tra Finance Input");
  assert.match(out("B17"),/Finance Input/);
  assert.equal(out("B16"),"n.a.");
  assert.equal(verified(),3);
  for (const col of "GHIJKLMNO") for (const row of [45,57,61]) {
    assert(blank(f(col+row)),"Unverified Actual chain must withhold Finance!"+col+row);
  }
  keepHistory();
};
try {
  forecast();
  put(input,"G58",null); put(control,"C6",4); w.recalculate();
  pending(); capture("April close requested with missing receipt");

  // This is the uncovered transition: leave the unfinished actuals staged.
  put(control,"C6",3); w.recalculate();
  assert(blank(val(input,"G58")),"Rolling back must not fill the staged receipt");
  assert.equal(val(input,"G70"),false,"Staged Actual must still be incomplete after rollback");
  forecast(); capture("Rollback restores forecast without repairing staged Actual");

  put(control,"C6",4); w.recalculate();
  pending(); capture("Repeated request must still withhold the incomplete chain");

  put(input,"G58",receipt); w.recalculate();
  assert.equal(val(control,"C6"),4,"Complete the existing request without changing its cutoff");
  assert.equal(val(input,"G70"),true);
  assert.equal(f("G82"),true);
  assert.equal(out("C7"),"OK");
  assert.equal(verified(),12);
  near(f("G45"),35.123977,"Completed April Actual ending cash");
  near(f("G61"),0,"Completed April balance sheet must reconcile");
  near(f("O45"),32.69757037256801,"Forecast year-end must carry the completed April Actual");
  keepHistory(); capture("Complete the same April close by restoring the original receipt");
} finally {
  put(input,"G58",receipt); put(control,"C6",3); w.recalculate();
  assert.equal(await hash(),pin,"The source workbook must remain byte-for-byte unchanged");
}
forecast();
console.log(JSON.stringify({status:"PASS",sha256:pin,events},null,2));
