#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const fail = (m) => { console.error(`FAIL: ${m}`); process.exitCode = 1; };
const contractPath = path.join(root, "data/planning/operating_plan_input_contract.json");
const summaryPath = path.join(root, "data/planning/three_year_operating_plan_summary.json");
const recPath = path.join(root, "data/planning/operating_plan_reconciliation.csv");
if (!fs.existsSync(contractPath)) fail("input contract missing");
if (!fs.existsSync(summaryPath)) fail("plan summary missing");
if (!fs.existsSync(recPath)) fail("independent reconciliation missing");
if (fs.existsSync(summaryPath)) {
  const b = JSON.parse(fs.readFileSync(summaryPath, "utf8")).baseline;
  for (const [k, expected] of [["revenue_vnd",82.5138],["gross_profit_vnd",26.915],["opex_vnd",14.0194],["ebitda_proxy_vnd",12.8956],["contribution_vnd",24.2074],["ccc_days",54]]) if (Math.abs(Number(b[k]) - expected) > .001) fail(`${k} expected ${expected}, got ${b[k]}`);
}
const rec = fs.readFileSync(recPath, "utf8");
if (!rec.includes("BASE,FY2026,Revenue") || !rec.includes("PASS")) fail("independent FY2026 reconciliation is incomplete");
const rows = rec.trim().split(/\r?\n/).slice(1);
if (rows.some(r => r.split(",")[9] === "FAIL")) fail("reconciliation contains FAIL rows");
const plan = fs.readFileSync(path.join(root, "data/planning/three_year_operating_plan.csv"), "utf8");
const [header, ...planRows] = plan.trim().split(/\r?\n/).map(line => line.split(","));
const columns = Object.fromEntries(["fiscal_year", "period", "grain", "scenario", "cash_closing_vnd", "debt_closing_vnd", "liquidity_status"].map(name => [name, header.indexOf(name)]));
if (Object.keys(columns).some(name => header.filter(value => value === name).length !== 1)) {
  fail("annual plan must contain one of each required period, scenario and liquidity column");
} else {
  const pending = new Set(["FY2026", "FY2027", "FY2028"].flatMap(year => ["BASE", "UPSIDE", "DOWNSIDE"].map(scenario => `${year}/${scenario}`)));
  for (const row of planRows) {
    const year = row[columns.fiscal_year];
    const key = `${year}/${row[columns.scenario]}`;
    if (row.length !== header.length || row[columns.period] !== year || row[columns.grain] !== "YEAR" || !pending.delete(key)) {
      fail(`unexpected, duplicate or malformed annual scenario row: ${key}`);
    }
    if (row[columns.cash_closing_vnd] !== "WITHHELD" || row[columns.debt_closing_vnd] !== "WITHHELD" || row[columns.liquidity_status] !== "OPENING_STATE_RECONCILIATION_PENDING") {
      fail(`${key}: closing cash and debt must both stay WITHHELD pending opening-state reconciliation`);
    }
  }
  if (pending.size) fail(`missing annual scenario rows: ${[...pending].join(", ")}`);
}
if (fs.readFileSync(path.join(root, "scripts/build_three_year_operating_plan.mjs"), "utf8").includes("monthly_income_statement.csv")) fail("deprecated monthly statement used as plan baseline");
if (!process.exitCode) console.log("PASS: three-year operating plan contract and independent reconciliation");
