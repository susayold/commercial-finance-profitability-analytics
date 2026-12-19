#!/usr/bin/env node
// Optional in-memory checks: an invalid selected working-capital day does not release cash.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [file = "site/public/downloads/VietNova_FPA_Excel_v2.xlsx", pin =
  "f3e13ab853b7cfa24c3131da5328f2f2374bed17047d696286a280ce083e0e65"] = process.argv.slice(2);
assert.match(pin, /^[0-9a-f]{64}$/, "Pass an exact workbook SHA-256 for alternate inputs");
const path = resolve(file);
const sha = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await sha(), pin, "Wrong workbook bytes");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime, "_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const range = (s,a) => w.worksheets.getItem(s).getRange(a);
const val = (s,a) => range(s,a).values[0][0];
const set = (s,a,v) => { range(s,a).values = [[v]]; };
const f = a => val("Finance",a), c = a => val("CFO View",a), fi = a => val("Finance Input",a);
const blank = x => x==="" || x===null;
const near = (a,b) => typeof a==="number" && Math.abs(a-b)<=1e-6;
const months = Array.from("DEFGHIJKLMNO");
const ties = () => months.filter(m => val("Checks",m+"17")==="Khớp").length;
const history = () => Array.from("DEF").map(m => [15,20,23,24,45,52,53,54,55,56,57,58,61,72,73,82,84,85,86,87].map(i=>f(m+i)));
let checked = 0;

try {
  w.recalculate();
  assert.equal(val("Control","C5"),"Base");
  assert.equal(val("Control","C6"),3);
  assert.equal(ties(),12);
  assert(near(f("G45"),47.70790713333334));
  const start = history(), budget = c("I12"), ebitda = c("H12");
  const preserve = (expectedEbitda=ebitda) => {
    assert.deepEqual(history(),start,"Closed Actuals changed");
    assert(near(c("I12"),budget) && near(c("H12"),expectedEbitda),"Working capital changed independent approved budget or EBITDA");
  };
  for (const [name,address,original,position] of [
    ["DSO","G17",28,"G53"], ["DIO","G21",25,"G54"], ["DPO","G25",26,"G72"],
  ]) {
    assert.equal(fi(address),original);
    for (const input of [-1,null,"invalid",String(original)]) {
      set("Finance Input",address,input); w.recalculate();
      preserve();
      assert.equal(f("G82"),false,name+" "+JSON.stringify(input)+": invalid raw input shown as ready");
      assert.equal(f("G85"),false);
      assert.equal(c("C7"),"Kiểm tra Finance Input");
      assert.match(c("B17"),/Finance Input/);
      assert.equal(c("B16"),"n.a.");
      assert.equal(ties(),3);
      for (const m of months.slice(3)) {
        for (const row of [45,52,57,61]) assert(blank(f(m+row)),name+" "+JSON.stringify(input)+" unexpectedly published "+m+row);
      }
      checked++;
    }
    set("Finance Input",address,0); w.recalculate();
    preserve();
    assert.equal(f("G82"),true,name+" zero was wrongly rejected");
    assert.equal(f("G85"),true);
    assert.equal(c("C7"),"OK");
    assert(near(f(position),0),name+" zero timing gives wrong balance");
    if (name==="DPO") {
      assert(blank(f("G45")),"0 DPO is valid but this forecast lacks cash after paying opening and current suppliers");
      assert.equal(f("G48"),"Chưa có nguồn bù");
      assert(near(f("G47"),17.8264262));
      assert.match(c("B17"),/tài trợ/);
    } else {
      assert(near(f("G45"),name==="DSO"?94.0120326:54.205240466667));
      assert.equal(ties(),12);
    }
    checked++;
    set("Control","C6",4);
    set("Finance Input",address,"invalid");
    w.recalculate();
    preserve(101.098889); // Legitimate shift of April to Actual changes full-year outlook.
    assert.equal(c("C7"),"OK","Inactive forecast data masked April Actual");
    assert(near(f("G45"),35.123977));
    assert.equal(ties(),12);
    checked++;
    set("Finance Input",address,original);
    set("Control","C6",3);
  }
  set("Finance Input","G18","invalid"); w.recalculate();
  preserve();
  assert.equal(c("C7"),"OK","An inactive Upside input masked Base");
  assert(near(f("G45"),47.70790713333334)); assert.equal(ties(),12);
  checked++;
  console.log("PASS: "+checked+" working-capital acceptance cases (selected, zero, inactive Actual and inactive scenario); source checked.");
} finally {
  assert.equal(await sha(),pin,"Source workbook changed");
}
