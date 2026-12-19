#!/usr/bin/env node
// Optional acceptance test for isolating a forecast-only tax input from closed Actuals.
// Pass the prior workbook path and SHA-256 explicitly to reproduce the defect (expected exit 1). No workbook is written.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const [file = "site/public/downloads/VietNova_FPA_Excel_v2.xlsx", expectedSha =
  "0b295d197928d6ebb3f5a7df579a0eb1415a56eef06945f400d9232d546d8dac"] = process.argv.slice(2);
assert.match(expectedSha,/^[0-9a-f]{64}$/,"Pass the exact candidate SHA-256 as the second argument to test changed bytes");
const path = resolve(file);
const sha = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await sha(),expectedSha,"Wrong workbook bytes");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime,"_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));
const range = (s,a) => w.worksheets.getItem(s).getRange(a);
const get = (s,a) => range(s,a).values[0][0];
const set = (s,a,v) => { range(s,a).values = [[v]]; };
const f = a => get("Finance",a), d = a => get("CFO View",a);
const periods = Array.from("DEFGHIJKLMNO");
const checks = c => get("Checks",c+"17");
const setup = (cutoff, rate) => {
  set("Control","C6",cutoff);
  set("Finance Input","C94",rate);
  w.recalculate();
};
const near = (x,y) => typeof x === "number" && Math.abs(x-y)<=1e-6;
const blank = x => x===null || x==="";
const actualCash = [30.027219,31.175761,27.659869,35.123977];
const actualTax = [.10,.18,.20,.22];
const ytdEbitda = {3:17.028351,4:26.835555};
const failures = [];
const valid = (ok,label) => { if (!ok) failures.push(label); };

try {
  w.recalculate();
  assert.equal(get("Control","C5"),"Base");
  assert.equal(get("Control","C6"),3);
  assert.equal(get("Finance Input","C94"),.2);
  const baseAprilTax = f("G21"), baseAprilCash = f("G45");
  for (const n of [3,4]) {
    setup(n,.2);
    assert(periods.every(c=>checks(c)==="Khớp"),n+"-month valid fixture does not tie");
    assert(near(d("L12"),ytdEbitda[n]),n+"-month fixture does not have the known YTD Actual EBITDA");
    periods.slice(0,n).forEach((c,i) => {
      assert(near(f(c+"45"),actualCash[i]),c+" baseline Actual cash");
      assert(near(f(c+"21"),actualTax[i]),c+" baseline Actual tax");
    });
    for (const rate of [null,-.1,1.001,"0.20"]) {
      const label = n+" closed, forecast tax "+JSON.stringify(rate);
      setup(n,rate);
      const closed = periods.slice(0,n);
      const future = periods.slice(n);
      closed.forEach((c,i) => {
        assert.equal(f(c+"82"),true,label+": Actual source incomplete");
        assert(near(f(c+"21"),actualTax[i]),label+": recorded Actual tax changed "+c+"21");
        assert(near(f(c+"44"),actualCash[i]),label+": raw Actual cash changed "+c+"44");
        valid(near(f(c+"45"),actualCash[i]),label+": incorrect loss of reported Actual cash "+c+"45");
        valid(checks(c)==="Khớp",label+": incorrect loss of closed Actual reconciliation "+c+"17");
      });
      valid(future.every(c=>blank(f(c+"45")) && blank(f(c+"52"))),label+": forecast cash or BS cash released from invalid tax assumptions");
      valid(future.every(c=>[21,22,23,24,28].every(row=>blank(f(c+row)))),label+": invalid tax releases forecast tax, after-tax earnings or cash flow");
      assert(future.every(c=>typeof f(c+"15")==="number"),label+": pre-tax EBITDA needlessly withheld");
      assert(near(d("L12"),ytdEbitda[n]),label+": YTD Actual EBITDA changed");
      valid(/Finance Input/i.test(d("C7")),label+": readiness banner does not route to Finance Input");
      valid(/Finance Input/i.test(d("B17")),label+": CFO action does not route to Finance Input");
      valid(d("B16")==="n.a.",label+": a partial path was reported as a usable year-wide minimum");
      console.log(JSON.stringify({case:label,actualCash:closed.map(c=>f(c+"45")),
        closedChecks:closed.map(checks),firstForecastCash:f(future[0]+"45"),readiness:d("C7")}));
    }
    setup(n,0);
    assert(near(f(periods[n]+"21"),0),"Numeric 0% actual forecast driver must remain valid");
    assert(periods.every(c=>checks(c)==="Khớp"),"Valid forward zero falsely withholds cash");
    setup(n,1);
    assert.equal(f(periods[n]+"82"),true,"Numeric 100% is the valid upper bound of the forecast input");
  }
  const originalAprilTax = get("Finance Input","G67");
  setup(4,null);
  set("Finance Input","G67",null); w.recalculate();
  assert.equal(f("G82"),false,"A missing source still invalidates the claimed April close");
  assert(blank(f("G45")),"A missing Actual tax cannot establish April Actual cash");
  assert(periods.slice(4).every(c=>blank(f(c+"45"))),"Invalid forecast tax still withholds the path");
  periods.slice(0,3).forEach((c,i)=>valid(near(f(c+"45"),actualCash[i]),"April source loss masked earlier confirmed cash "+c+"45"));
  set("Finance Input","G67",originalAprilTax);
  setup(3,.4);
  assert(near(f("G21"),2*baseAprilTax) && f("G45")<baseAprilCash,"Valid 40% forecast tax did not flow into April");
  periods.slice(0,3).forEach((c,i)=>assert(near(f(c+"45"),actualCash[i]),c+" historical cash altered by valid forecast tax"));
  setup(3,.2);
  assert(near(f("G45"),baseAprilCash) && periods.every(c=>checks(c)==="Khớp"),"Restoration failed");
  assert.deepEqual(failures,[],"Forecast-only tax validation leaked into reported Actuals or did not identify its source");
  console.log("PASS: closed cash and checks stay released; invalid forward periods are withheld with the correct source message.");
} finally {
  assert.equal(await sha(),expectedSha,"Workbook file changed");
}
