#!/usr/bin/env node
// Optional spreadsheet-engine regression. Opens the pinned XLSX, never saves it.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const path = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const pin = "3896a68f25ed73cd327fde422822ac2008932064631c4b7f65ce2804938b2933";
const hash = async () => createHash("sha256").update(await readFile(path)).digest("hex");
assert.equal(await hash(), pin, "Workbook differs from the pinned FY2027 release");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { FileBlob, SpreadsheetFile } = runtime
  ? await import(createRequire(resolve(runtime, "_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(path));

const range = (sheet, addr) => w.worksheets.getItem(sheet).getRange(addr);
const get = (sheet, addr) => range(sheet, addr).values[0][0];
const ctl = (addr, value) => { range("Control", addr).values = [[value]]; };
const f = (col, row) => get("Finance", col+row);
const cfo = addr => get("CFO View", addr);
const month = [..."DEFGHIJKLMNO"];
const closedRows = [8,10,13,15,18,20,21,22,23,24,26,27,29,33,36,37,43,45,53,54,55,56,57,61,70,71,72,73,78,82,83,84,85,86];
const balancedRows = [25,61,79,80]; // CFO, balance sheet, cash and debt tie-outs
const roll = [[29,45],[30,53],[31,54],[32,72],[33,55],[34,56],[35,73],[36,70],[37,71],[38,78]];
const snapshot = cols => cols.map(col => closedRows.map(row => f(col,row)));
const budget = () => month.map(col => [14,15,16,17].map(row => get("Commercial",col+row)).concat(f(col,16)).map(x => x === 0 ? 0 : x));
const tied = () => month.filter(col => get("Checks",col+"17")==="Khớp").length;
const near = (got, want, reason) => {
  assert.equal(typeof got,"number",reason);
  assert(Math.abs(got-want)<=1e-6, reason+": "+got+" vs "+want);
};
const same = (got, want, cols, reason) => {
  assert.equal(got.length, want.length, reason);
  got.forEach((row,i) => row.forEach((value,j) => {
    const expected = want[i][j];
    const at = reason+" (Finance!"+cols[i]+closedRows[j]+")";
    if (typeof expected === "number") near(value,expected,at);
    else assert.equal(value,expected,at);
  }));
};
const tiedRows = col => balancedRows.forEach(row => near(f(col,row),0,"Finance!"+col+row+" must tie to 1 VND"));
const withheld = value => value==="" || value===null;

w.recalculate();
assert.equal(get("Control","C5"),"Base");
assert.equal(get("Control","C6"),3);
assert.equal(tied(),12);
const saved = snapshot(month);
const savedBudget = budget();
near(f("G",10),86.604711,"Saved April net sales must be forecast");
near(f("G",45),47.70790713333334,"Saved April cash must be forecast");

const outcomes = [];
try {
  ctl("C6",4);
  w.recalculate();
  assert.equal(f("G",8),"Actual mô phỏng");
  assert.equal(f("H",8),"Dự phóng");
  near(f("G",10),93.990088,"April net sales must switch to the preloaded actual");
  near(f("G",45),35.123977,"April ending cash must switch to the preloaded actual");
  same(snapshot(month.slice(0,3)),saved.slice(0,3),month.slice(0,3),"Promoting April must not revise Jan–Mar actuals");
  const closed = snapshot(month.slice(0,4));
  const caseValues = [
    ["Base",89.958017,53.830672139091234],
    ["Upside",103.80757,73.06593722317032],
    ["Downside",74.027703,null],
  ];
  for (const [scenario, maySales, mayCash] of caseValues) {
    ctl("C5",scenario);
    w.recalculate();
    same(snapshot(month.slice(0,4)),closed,month.slice(0,4),scenario+" changed a closed month");
    assert.deepEqual(budget(),savedBudget,scenario+" changed an approved budget");
    month.slice(0,4).forEach(tiedRows);
    for (const [opening,closing] of roll) near(f("H",opening),f("G",closing),"May opening must carry April closing (Finance!H"+opening+"/G"+closing+")");
    near(f("H",10),maySales,scenario+" must change May forecast net sales, not April actual");
    if (mayCash===null) {
      near(f("H",47),19.45185081061394,"Downside May cash-floor gap");
      assert.equal(cfo("G16"),get("Control","H7"),"Downside first cash gap must be May");
      assert.equal(cfo("D16"),"≥ 19.4","Incomplete cash path must show a conservative lower bound");
      assert.match(cfo("B17"),/tài trợ/,"A confirmed shortfall must request funding");
      for (const col of month.slice(4)) for (const row of [45,52,57,61]) {
        assert(withheld(f(col,row)),"Downside must withhold Finance!"+col+row+" from May onward");
      }
      assert.equal(tied(),4);
    } else {
      near(f("H",45),mayCash,scenario+" May ending cash");
      month.forEach(tiedRows);
      assert.equal(tied(),12);
    }
    outcomes.push({scenario, aprilSales:f("G",10), aprilCash:f("G",45), maySales:f("H",10),
      mayCash:f("H",45), verifiedMonths:tied()});
  }
} finally {
  ctl("C5","Base");
  ctl("C6",3);
  w.recalculate();
  assert.equal(await hash(),pin,"The source XLSX must remain byte-for-byte unchanged");
}
same(snapshot(month),saved,month,"Restoring the original cutoff and scenario must restore the saved build");
assert.deepEqual(budget(),savedBudget,"Reset must restore the original budget");
assert.equal(tied(),12);
console.log(JSON.stringify({status:"PASS",sha256:pin,actualCellsComparedPerCase:4*closedRows.length,outcomes},null,2));
