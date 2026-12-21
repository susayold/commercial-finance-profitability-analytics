#!/usr/bin/env node
// Opt-in replay of a known limitation of the pinned FY2027 workbook.
// Applies a C93 readiness/scope counterfactual in RAM only. Never exports an XLSX.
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
const get = (s, a) => cell(s, a).values[0][0];
const put = (s, a, v) => { cell(s, a).values = [[v]]; };
const clear = (s, a) => cell(s, a).clear({ applyTo: "contents" });
const months = Array.from("DEFGHIJKLMNO");
const blank = v => v === null || v === "";
const rows = [10, 15, 16, 18, 19, 20, 21, 22, 23, 24, 26, 27, 29, 44, 45, 46, 50, 52, 55, 57, 61, 70, 71, 73, 78, 82, 84, 85, 86];
// Excel displays numeric +0 and -0 the same; do not equate a blank or text "0" with either.
const financeRow = r => cell(F, "D" + r + ":O" + r).values[0].map(v => v === 0 ? 0 : v);
const read = () => {
  w.recalculate();
  return {
    cutoff: get(C, "C6"), life: get(X, "C93"), c7: get(V, "C7"), action: get(V, "B17"),
    values: Object.fromEntries(rows.map(r => [r, financeRow(r)])),
    checks: cell(K, "D17:O17").values[0]
  };
};
const ties = p => p.checks.filter(v => v === "Khớp").length;
const near = (actual, expected, label) =>
  assert(typeof actual === "number" && Math.abs(actual - expected) <= 0.000001,
    label + ": " + actual + " vs " + expected);
const hold = (p, first, rs, label) => {
  for (const r of rs) {
    assert(p.values[r].slice(first).every(blank), label + ": expected blanks in Finance row " + r);
  }
};
const history = (p, valid, count) => {
  for (const r of rows) {
    assert.deepEqual(p.values[r].slice(0, count), valid.values[r].slice(0, count),
      "Booked Actual changed in Finance row " + r);
  }
  assert.deepEqual(p.checks.slice(0, count), valid.checks.slice(0, count));
};
const observe = (caseName, p) => ({
  case: caseName, cutoff: p.cutoff, life: p.life, readiness: p.c7, action: p.action,
  januaryCash: p.values[45][0], aprilCash: p.values[45][3],
  aprilDepreciation: p.values[18][3], aprilEBIT: p.values[19][3],
  aprilCFO: p.values[23][3], decemberCash: p.values[45][11], reconciledMonths: ties(p)
});
const swap = (formula, from, to) => {
  assert.equal(formula.split(from).length, 2, "Exact release formula anchor changed: " + from);
  return formula.replace(from, to);
};
const typedLife = ref =>
  "IFERROR(AND(COUNT(" + ref + ")=1,TYPE(" + ref + ")=1," + ref + ">0),FALSE)";
const lifeLocal = typedLife("$C$93");
const lifeFinance = typedLife("'Finance Input'!$C$93");
const oldGlobal = "COUNT('Finance Input'!$C$92:$C$93,'Finance Input'!$C$95)=3,'Finance Input'!$C$92>0,'Finance Input'!$C$93>0";
const oldFinanceAction = '"Kiểm tra Finance Input ở kỳ thiếu dữ liệu."';
const lifeAction = "Kiểm tra số tháng khấu hao tại Finance Input C93.";
const genericFinanceAction = JSON.parse(oldFinanceAction);
const after = (c, row, expr) =>
  "IF(IF(" + (months.indexOf(c) + 1) + "<=Control!$C$6,TRUE,COUNT(" + c + row + ")=1)," + expr + ',"")';
const slots = [
  [X, "D71:O71", f => swap(f, "$C$94<=1)", "$C$94<=1," + lifeLocal + ")")],
  [F, "D18:O18", (f, m) => swap(f, m + "91+" + m + "92)", "IF(" + lifeFinance + "," + m + "91+" + m + '92,""))')],
  [F, "D19:O19", (f, m) => swap(f, m + "15-" + m + "18", after(m, 18, m + "15-" + m + "18"))],
  [F, "D55:O55", (f, m) => {
    const core = m + "33+" + m + "68-" + m + "18";
    return swap(f, core, after(m, 18, core));
  }],
  [F, "D84:O84", (f, m) => swap(f, oldGlobal,
    "COUNT('Finance Input'!$C$92,'Finance Input'!$C$95)=2,'Finance Input'!$C$92>0,IF(" +
      (months.indexOf(m) + 1) + "<=Control!$C$6,TRUE," + lifeFinance + ")")],
  [V, "B17", f => swap(f, oldFinanceAction,
    // Under invalid C93 every open row 85 is false. Require all declared Actual release gates
    // to pass before giving a C93-specific action, so a second problem in booked data is not hidden.
    "IF(AND(Control!$C$6<12,COUNTIF(Finance!$D$85:$O$85,TRUE)=Control!$C$6,NOT(" +
      lifeFinance + ')),"' + lifeAction + '",' + oldFinanceAction + ")")]
].map(([s, a, change]) => {
  const range = cell(s, a), old = range.formulas[0];
  const trial = old.map((f, i) => change(f, months[i]));
  return { range, old, trial };
});
const install = version => {
  for (const s of slots) s.range.formulas = [s[version]];
};
const cutoff = n => put(C, "C6", n);
const life = n => n === null ? clear(X, "C93") : put(X, "C93", n);
const results = [];
const base = new Map();
const booked = new Map([[3, 3], [4, 4], [12, 4]]);
const same = (a, b, label) => assert.deepEqual(a, b, label);
const start = read();
const original = { floor: get(X, "C95"), receipt: get(X, "G58"), inventory: get(X, "C78") };
assert.equal(get(C, "C5"), "Base");
assert.equal(start.cutoff, 3);
assert.equal(start.life, 30);

try {
  for (const n of booked.keys()) {
    cutoff(n);
    const valid = n === 3 ? start : read();
    base.set(n, valid);
    assert.equal(ties(valid), n === 12 ? 4 : 12);
    near(valid.values[45][0], 30.027219, "Pinned January cash");
    near(valid.values[45][3], n === 3 ? 47.707907 : 35.123977, "Pinned April cash");
    if (n === 12) {
      assert.equal(valid.c7, "Kiểm tra Sales Input", "Original archive only has four completed Actual months");
      hold(valid, 4, [45, 52, 57], "Original missing May–December booked records");
    }
    results.push(observe("valid original", valid));

    life(null);
    const old = read();
    assert.equal(old.life, null);
    assert.equal(ties(old), 0, "Pinned defect: unscoped C93 erases supported booked reconciliations");
    assert.equal(old.c7, valid.c7, "Pinned defect: no new source warning for C93");
    hold(old, 0, [45, 52, 57, 61], "Pinned defect: official historical balances");
    for (const r of [18, 19, 21, 22, 23, 24]) {
      same(old.values[r].slice(0, booked.get(n)), valid.values[r].slice(0, booked.get(n)), "Source-backed booked row " + r);
    }
    if (n === 3) {
      near(old.values[18][3], 2, "Pinned defect: open April silently treats new-asset D&A as zero");
      near(old.values[19][3], 5.957102, "Pinned defect: this flows into provisional EBIT");
    }
    results.push(observe("pinned limitation with missing life", old));
    life(30);
  }
  assert.equal(results.length, 6);
  console.error("Pinned C93 limitation reproduced at cutoffs 3/4/12.");

  // Comparing a positive noninteger to the unchanged calculation avoids inventing a whole-month policy.
  cutoff(3);
  life(30.5);
  const fractionalOriginal = read();
  assert.equal(ties(fractionalOriginal), 12);
  install("trial");
  same(read(), fractionalOriginal, "Positive fractional life uses the existing model arithmetic");
  life(30);

  const trialCase = (n, valid, label) => {
    const p = read(), supported = booked.get(n);
    history(p, valid, supported);
    assert.equal(ties(p), supported, label + ": closed history must still reconcile");
    hold(p, supported, [45, 52, 57, 61], label + ": no unconfirmed BS/cash");
    if (n !== 12) {
      hold(p, n, [18, 19, 21, 22, 23, 24, 55], label + ": C93-dependent forecast amounts");
      same(p.values[15], valid.values[15], "Pre-depreciation EBITDA is independent of C93");
      same(p.values[16], valid.values[16], "Approved budget is independent of C93");
      assert(p.values[82].slice(n).every(x => x === false), "Finance forecast source gate must fail");
      assert.equal(p.c7, "Kiểm tra Finance Input");
      assert.equal(p.action, lifeAction, "Controller action must identify C93");
    } else {
      assert.equal(p.c7, valid.c7);
      assert.equal(p.action, valid.action, "No C93 warning in forecast-inactive cutoff 12");
    }
    results.push(observe(label, p));
  };

  for (const n of booked.keys()) {
    cutoff(n);
    const valid = base.get(n);
    same(read(), valid, "Valid life leaves the original result unchanged at cutoff " + n);
    life(null);
    trialCase(n, valid, "RAM counterfactual with missing life");
    life(30);
  }

  console.error("Counterfactual missing life preserves available booked history at all three cutoffs.");
  cutoff(3);
  for (const bad of [0, -1, "30"]) {
    life(bad);
    assert.equal(get(X, "C93"), bad, "Test must retain the input's stored type");
    trialCase(3, base.get(3), "RAM counterfactual rejects " + typeof bad + " " + bad);
  }

  // Releasing sound Actuals does not bypass another source, opening balance or cutoff control.
  cutoff(4);
  life(null);
  clear(X, "G58");
  let negative = read();
  history(negative, base.get(4), 3);
  hold(negative, 3, [45, 52], "Missing booked collections still withhold April and following cash");
  assert.equal(ties(negative), 3);
  assert.equal(negative.values[82][3], false);
  assert.equal(negative.action, genericFinanceAction, "Do not hide a competing booked-input issue");
  results.push(observe("unrelated booked source guard", negative));
  put(X, "G58", original.receipt);

  cutoff(3);
  clear(X, "C95");
  negative = read();
  hold(negative, 0, [45, 52], "Original C95 requirement still applies");
  assert.equal(ties(negative), 0);
  assert.equal(negative.action, genericFinanceAction, "Do not imply C93 is the only issue when C95 is missing");
  results.push(observe("unchanged C95 prerequisite", negative));
  put(X, "C95", original.floor);

  put(X, "C78", original.inventory + 1);
  negative = read();
  hold(negative, 0, [45, 52], "Unbalanced opening BS still withholds cash");
  near(negative.values[50][0], 1, "Opening balance residual is VND 1m");
  assert.equal(ties(negative), 0);
  assert.equal(negative.action, genericFinanceAction, "Do not imply C93 is the only issue when opening BS fails");
  results.push(observe("unchanged opening balance guard", negative));
  put(X, "C78", original.inventory);

  cutoff(3.5);
  negative = read();
  hold(negative, 0, [45, 52], "Invalid cutoff still withholds cash");
  assert.equal(ties(negative), 0);
  assert.equal(negative.c7, "Số tháng khai báo không hợp lệ");
  results.push(observe("unchanged invalid cutoff guard", negative));
} finally {
  install("old");
  cutoff(3);
  life(30);
  put(X, "G58", original.receipt);
  put(X, "C95", original.floor);
  put(X, "C78", original.inventory);
  same(read(), start, "Restore exact original reported, budget and guard outputs");
  for (const s of slots) same(s.range.formulas[0], s.old, "Restore original formula tokens");
  assert.equal(await hash(), pin, "Source workbook changed");
}

console.log(JSON.stringify({
  status: "PASS", digest: pin, results,
  note: "Pinned limitation reproduced; trial conservatively requires positive numeric C93 in active forecast regardless of current commissioned stock. Not Excel policy, XLSX output, or native Windows verification. At cutoff 12 the archive still has only four supported Actual months."
}, null, 2));
