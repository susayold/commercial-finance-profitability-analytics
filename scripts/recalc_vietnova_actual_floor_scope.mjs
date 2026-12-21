#!/usr/bin/env node
// Opt-in diagnostic for a known limitation of the pinned FY2027 release.
// The trial gate is evaluated in memory only. This does not fix, export or change the XLSX.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const source = resolve(process.argv[2] ?? "site/public/downloads/VietNova_FPA_Excel_v2.xlsx");
const pin = "b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e";
const hash = async () => createHash("sha256").update(await readFile(source)).digest("hex");
assert.equal(await hash(), pin, "Workbook differs from the pinned release");
const runtime = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
const { SpreadsheetFile, FileBlob } = runtime
  ? await import(createRequire(resolve(runtime, "_resolve.cjs")).resolve("@oai/artifact-tool"))
  : await import("@oai/artifact-tool");
const w = await SpreadsheetFile.importXlsx(await FileBlob.load(source));
const F = "Finance", X = "Finance Input", C = "Control", K = "Checks", V = "CFO View";
const cell = (s, a) => w.worksheets.getItem(s).getRange(a);
const val = (s, a) => cell(s, a).values[0][0];
const put = (s, a, v) => { cell(s, a).values = [[v]]; };
const clear = (s, a) => cell(s, a).clear({ applyTo: "contents" });
const blank = v => v === null || v === "";
const near = (x, y, label) => assert(typeof x === "number" && Math.abs(x - y) <= 0.000001, label + ": " + x + " vs " + y);
const same = (a, b, label) => assert.equal(JSON.stringify(a), JSON.stringify(b), label);
const row = r => cell(F, "D" + r + ":O" + r).values[0];
const ties = a => a.checks.filter(v => v === "Khớp").length;
const summary = () => {
  w.recalculate();
  return {
    cutoff: val(C, "C6"), c7: val(V, "C7"), minimum: val(V, "B16"), gap: val(V, "D16"),
    action: val(V, "B17"), floor: row(46), cash: row(45), raw: row(44), cfo: row(23),
    ready: row(82), sign: row(84), release: row(85), budget: row(16),
    bookings: cell(F, "D9:F28").values, checks: cell(K, "D17:O17").values[0]
  };
};
const report = (caseName, a) => ({
  case: caseName, cutoff: a.cutoff, readiness: a.c7, januaryFloor: a.floor[0],
  januaryCash: a.cash[0], decemberCash: a.cash.at(-1), reconciledMonths: ties(a)
});
const held = (a, label) => {
  assert(a.cash.every(blank), label + ": official cash should be withheld");
  assert.equal(ties(a), 0, label + ": no monthly release");
};
const baseline = summary();
assert.equal(val(C, "C5"), "Base");
assert.equal(baseline.cutoff, 3);
assert.equal(val(X, "C95"), 12);
assert.equal(val(X, "D53"), 12);
assert.equal(ties(baseline), 12);
const gate = cell(F, "D84:O84");
const saved = gate.formulas[0];
const existing = "COUNT('Finance Input'!$C$92:$C$93,'Finance Input'!$C$95)=3";
const trial = "COUNT('Finance Input'!$C$92:$C$93)=2,IF(Control!$C$6=0,TRUE,COUNT('Finance Input'!$C$95)=1)";
assert.equal(saved.length, 12);
assert(saved.every(s => typeof s === "string" && s.split(existing).length === 2), "Exact release gate changed");
const results = [report("saved Base", baseline)];
try {
  clear(X, "C95");
  const oldActual = summary();
  held(oldActual, "Current release, cutoff 3 without historical floor");
  assert.equal(oldActual.c7, "OK");
  same(oldActual.bookings, baseline.bookings, "Booked January–March figures remain available");
  same(oldActual.cfo, baseline.cfo, "Operating cash calculation did not change");
  same(oldActual.raw, baseline.raw, "Provisional cash calculation did not change");
  same(oldActual.floor.slice(3), baseline.floor.slice(3), "Forecast floors still selected");
  results.push(report("current limitation, closed months present", oldActual));

  put(X, "C95", 12);
  put(C, "C6", 0);
  const allForecast = summary();
  assert.equal(ties(allForecast), 12);
  near(allForecast.cash[0], 33.671332767533826, "Cutoff-zero baseline January cash");
  near(allForecast.cash[11], 32.728671996567996, "Cutoff-zero baseline December cash");
  clear(X, "C95");
  const oldForecast = summary();
  held(oldForecast, "Current release, cutoff 0 without the inactive historical floor");
  assert.equal(oldForecast.c7, "OK");
  assert(oldForecast.sign.every(v => v === false) && oldForecast.release.every(v => v === false));
  same(oldForecast.floor, allForecast.floor, "All selected forecast floors remain valid");
  same(oldForecast.cfo, allForecast.cfo, "All operating cash flows remain unchanged");
  same(oldForecast.ready, allForecast.ready, "Selected forecast assumptions still pass readiness");
  same(oldForecast.raw, allForecast.raw, "Provisional path remains unchanged");
  results.push(report("current limitation, no closed months", oldForecast));

  gate.formulas = [saved.map(s => s.replace(existing, trial))];
  const scoped = summary();
  assert.equal(ties(scoped), 12, "Counterfactual cutoff zero must not require the inactive Actual floor");
  same(scoped, allForecast, "Cutoff-zero counterfactual exactly matches complete-control forecast");
  results.push(report("in-memory counterfactual, no closed months", scoped));

  clear(X, "D53");
  const missingForecast = summary();
  held(missingForecast, "Counterfactual still requires the selected January forecast floor");
  assert.equal(missingForecast.ready[0], false);
  assert.equal(missingForecast.c7, "Kiểm tra Finance Input");
  results.push(report("negative control, selected forecast floor missing", missingForecast));

  put(X, "D53", 12);
  put(C, "C6", 3);
  const scopedActual = summary();
  held(scopedActual, "Counterfactual keeps the existing historical-floor requirement when Actual months exist");
  same(scopedActual, oldActual, "Positive cutoff behavior was deliberately left unchanged");
  put(X, "C95", 0);
  const zero = summary();
  assert(zero.floor.slice(0, 3).every(n => n === 0));
  assert.equal(ties(zero), 12);
  same(zero.cash, baseline.cash, "True zero historical floor does not alter booked cash");
  results.push(report("positive control, historical floor is numeric zero", zero));
} finally {
  gate.formulas = [saved];
  put(C, "C6", 3);
  put(X, "C95", 12);
  put(X, "D53", 12);
  same(summary(), baseline, "Restore saved reporting, cash, budget, and sign controls");
  same(gate.formulas[0], saved, "Restore exact original guard formulas");
  assert.equal(await hash(), pin, "Source workbook changed");
}
console.log(JSON.stringify({ status: "PASS", digest: pin, results, note: "Known limitation reproduced. Counterfactual only in memory; this is not an Excel workbook fix or Windows verification." }, null, 2));
