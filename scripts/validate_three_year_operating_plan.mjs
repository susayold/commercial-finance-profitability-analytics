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
if (!fs.existsSync(recPath)) fail("FY2026 build-check file missing");
if (fs.existsSync(summaryPath)) {
  const b = JSON.parse(fs.readFileSync(summaryPath, "utf8")).baseline;
  for (const [k, expected] of [["revenue_vnd",82.5138],["gross_profit_vnd",26.915],["opex_vnd",14.0194],["ebitda_proxy_vnd",12.8956],["contribution_vnd",24.2074],["ccc_days",54]]) if (Math.abs(Number(b[k]) - expected) > .001) fail(`${k} expected ${expected}, got ${b[k]}`);
}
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

// Match the FY2026 builder's check file to the separately published annual plan.
// Its `_vnd` monetary fields are denominated in VND bn; day fields are whole days.
// This ties recorded build outputs, not actuals or an independent cash/debt forecast.
if (!process.exitCode) {
  const metrics = new Map([
    ["Revenue", "revenue_vnd"], ["Gross Profit", "gross_profit_vnd"],
    ["OPEX", "opex_vnd"], ["EBITDA Proxy", "ebitda_proxy_vnd"],
    ["DSO", "dso_days"], ["DIO", "dio_days"], ["DPO", "dpo_days"], ["CCC", "ccc_days"],
  ]);
  const scenarios = ["BASE", "UPSIDE", "DOWNSIDE"];
  const [recHeader, ...recRows] = fs.readFileSync(recPath, "utf8").trim().split(/\r?\n/).map(line => line.split(","));
  const required = ["scenario", "fiscal_year", "metric", "expected_value", "generated_value", "delta", "tolerance", "status", "evidence_class"];
  if (required.some(field => recHeader.filter(name => name === field).length !== 1) ||
      [...metrics.values()].some(field => header.filter(name => name === field).length !== 1)) {
    fail("FY2026 build-check fields are missing or duplicated");
  } else {
    const asNumber = raw => typeof raw === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
    const sourceByScenario = new Map(planRows.filter(row => row[columns.fiscal_year] === "FY2026")
      .map(row => [row[columns.scenario], row]));
    const missing = new Set(scenarios.flatMap(scenario => [...metrics.keys()].map(metric => `${scenario}/${metric}`)));
    for (const row of recRows) {
      const get = field => row[recHeader.indexOf(field)];
      const scenario = get("scenario"), metric = get("metric"), key = `${scenario}/${metric}`;
      if (row.length !== recHeader.length || get("fiscal_year") !== "FY2026" ||
          get("evidence_class") !== "SIMULATED/DERIVED" || !missing.delete(key)) {
        fail(`FY2026 build check: unexpected, duplicate or malformed row ${get("fiscal_year")}/${key}`);
        continue;
      }
      const field = metrics.get(metric);
      const dayMetric = field.endsWith("_days");
      const [expected, generated, delta, tolerance] = ["expected_value", "generated_value", "delta", "tolerance"]
        .map(name => asNumber(get(name)));
      const planValue = asNumber(sourceByScenario.get(scenario)[header.indexOf(field)]);
      const limit = dayMetric ? 0 : .001; // VND 1m (VND bn basis) or exact whole days
      if (![expected, generated, delta, tolerance, planValue].every(Number.isFinite) ||
          (dayMetric && ![expected, generated, delta, planValue].every(Number.isSafeInteger)) ||
          generated !== planValue || tolerance !== limit || get("status") !== "PASS" ||
          Math.abs(generated - expected) > limit + (dayMetric ? 0 : 1e-12) ||
          Math.abs(delta - (generated - expected)) > (dayMetric ? 0 : 0.0000015 + 1e-12)) {
        fail(`FY2026/${key}: build check does not reconcile (plan ${planValue}, recorded ${generated}, expected ${expected})`);
      }
    }
    if (missing.size) fail(`missing FY2026 build-check rows: ${[...missing].join(", ")}`);
  }
}
if (fs.readFileSync(path.join(root, "scripts/build_three_year_operating_plan.mjs"), "utf8").includes("monthly_income_statement.csv")) fail("deprecated monthly statement used as plan baseline");
if (!process.exitCode) console.log("PASS: three-year operating plan contract and FY2026 build-check tie (24 rows)");
