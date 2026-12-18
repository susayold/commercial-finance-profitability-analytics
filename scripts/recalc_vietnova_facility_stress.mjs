#!/usr/bin/env node
// Run with Node and @oai/artifact-tool available (or CODEX_PRIMARY_RUNTIME_NODE_MODULES).
// Does not modify or save the source XLSX. VND millions; TOL 1 VND = .000001m.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const file = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const bytes = await readFile(file);
const digest = createHash("sha256").update(bytes).digest("hex");
assert.equal(digest, "117523be8b6d041a4067aa6be5400ef3dc9ee25cdbaa5dacd0947c1f30212bcd", "Workbook differs from the pinned FY2027 release");
const loadArtifactTool = async () => {
  if (!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) return import("@oai/artifact-tool");
  const rq = createRequire(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, "_resolve.cjs"));
  return import(rq.resolve("@oai/artifact-tool"));
};
const { SpreadsheetFile, FileBlob } = await loadArtifactTool();
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(file));
const sheet = name => w.worksheets.getItem(name);
const get = (name, a) => sheet(name).getRange(a).values[0][0];
const put = (name, a, v) => { sheet(name).getRange(a).values = [[v]]; };
const row = (name, r) => sheet(name).getRange("D"+r+":O"+r).values[0];
const recalc = () => w.recalculate();
const cols = [..."DEFGHIJKLMNO"];
const cf = a => get("CFO View",a);
const fi = a => get("Finance Input",a);
const close = (got, expected, label) => {
  assert.equal(typeof got, "number", label);
  assert(Math.abs(got - expected) <= 1e-6, label + ": " + got + " vs " + expected);
};
const eq = (address, expected) => close(get("Finance",address), expected, "Finance!"+address);
const absent = (name, a) => assert.notEqual(typeof get(name,a), "number", name+"!"+a+" must be withheld");
const verifyTies = count => {
  const checks = row("Checks",17);
  assert.equal(checks.filter(x=>x==="Khớp").length, count);
  for (const c of cols.slice(0,count)) {
    for (const r of [25,61,79,80]) eq(c+r,0);
  }
};
recalc();
assert.equal(get("Control","C5"),"Base"); assert.equal(get("Control","C6"),3);
assert.deepEqual(["G17","H21","I49"].map(fi),[28,25,22]);
eq("I43",4.3475774215053775);eq("I45",12);eq("O45",32.579295004888);
verifyTies(12);

const original = {
  commercial: [10,13,14,17].map(r=>row("Commercial",r)),
  ebitda: [15,16].map(r=>row("Finance",r)),
  closed: [23,25,45,61].map(r=>row("Finance",r).slice(0,3))
};
function invariant() {
  assert.deepEqual([10,13,14,17].map(r=>row("Commercial",r)), original.commercial, "Sales, CM and their budgets must not move");
  assert.deepEqual([15,16].map(r=>row("Finance",r)), original.ebitda, "EBITDA and budget must not move");
  assert.deepEqual([23,25,45,61].map(r=>row("Finance",r).slice(0,3)), original.closed, "Closed Jan-Mar must not change");
}
const financeInput = "Finance Input";
const variants = [];
for (const cap of [22,10,0]) {
  put(financeInput,"G17",42); put(financeInput,"H21",30); put(financeInput,"I49",cap);
  recalc(); invariant();
  eq("G53",69.4561882);eq("G23",-1.6040246);eq("G24",-1.6040246);eq("G45",24.5558444);
  eq("H54",58.7825806451613);eq("H72",59.3760998959417);eq("H23",3.6998273647589);eq("H45",14.7556717647589);
  eq("I23",-0.0940663905654);eq("I24",-0.0940663905654);eq("I41",-0.83839462580645);
  if (cap===22) {
    eq("I43",12.83839462580645);eq("I45",12);eq("I47",0);eq("J20",.322545551632258);
    eq("J45",24.2761223613303);verifyTies(12);
  } else if (cap===10) {
    eq("I43",10);eq("I45",9.16160537419355);eq("I47",2.83839462580645);
    assert.equal(get("Finance","I48"),"Bổ sung nguồn bù");verifyTies(12);
  } else {
    eq("I43",0);eq("I44",-.83839462580645);eq("I47",12.83839462580645);
    assert.equal(get("Finance","I48"),"Chưa có nguồn bù");
    for (const c of cols.slice(5)) {
      absent("Finance",c+"45");absent("Finance",c+"61");
    }
    assert.equal(cf("B16"),"n.a.");
    assert.match(String(cf("D16")),/^≥\s*12[.,]8$/);
    verifyTies(5);
  }
  variants.push({cap, draw:get("Finance","I43"), rawCash:get("Finance","I44"),
    reportedCash:get("Finance","I45"), gap:get("Finance","I47"),
    verifiedMonths:row("Checks",17).filter(x=>x==="Khớp").length});
}
// Restore the saved Base state in memory and prove original disk bytes stayed unchanged.
put(financeInput,"G17",28);put(financeInput,"H21",25);put(financeInput,"I49",22);
recalc();invariant();eq("I43",4.3475774215053775);eq("O45",32.579295004888);verifyTies(12);
const scan = await w.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!",
  options:{useRegex:true,maxResults:20},summary:"Formula errors after test"});
assert.match(scan.ndjson,/matched 0 entries/);
assert.equal(createHash("sha256").update(await readFile(file)).digest("hex"),digest);
console.log(JSON.stringify({status:"PASS",sha256:digest,variants},null,2));
