#!/usr/bin/env node
import fs from "node:fs";
import { readPage8ScenarioMargins, checkPage8ScenarioMarginPayload } from "./page8_scenario_margin.mjs";
const root = process.cwd();
const data = JSON.parse(fs.readFileSync(`${root}/site/data/generated/page8-forecast.json`, "utf8"));
const backtest = JSON.parse(fs.readFileSync(`${root}/data/forecast/rolling_origin_revenue_backtest_summary.json`, "utf8"));
const snapshot = JSON.parse(fs.readFileSync(`${root}/data/governance/recruiter_metric_snapshot.json`, "utf8"));
try {
  checkPage8ScenarioMarginPayload(data, readPage8ScenarioMargins(snapshot));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const fails = [];
if (Object.hasOwn(data, 'sensitivity')) fails.push('unsupported one-driver EBITDA sensitivities must not ship');
const expect = { Base:[82.5138,12.8956,54], Upside:[85.7182,17.4496,48], Downside:[76.9061,3.4933,68] };
for (const row of data.scenarioRange) { const e = expect[row.name]; if (!e || Math.abs(row.revenue-e[0])>.001 || Math.abs(row.ebitda-e[1])>.001 || row.ccc !== e[2]) fails.push(`${row.name} scenario mismatch`); }
if (data.gateA.status !== "OPEN" || data.gateA.liveAccuracyClaimAllowed) fails.push("Gate A must remain OPEN and blocked");
if (data.liquidity.status !== "WITHHELD_PENDING_OPENING_STATE_RECONCILIATION") fails.push("long-range cash must be withheld");
for (const key of ['forecastVersions','accuracyRehearsal','historicalBacktest','longRangeDrivers','decisionThresholds','longRangeOutlook','planReconciliation']) if (!data[key]) fails.push(`${key} missing from contract`);
if (data.historicalBacktest.status !== 'PASS' || data.historicalBacktest.evidenceClass !== 'SIMULATED_HISTORICAL_BACKTEST' || data.historicalBacktest.liveAccuracyClaimAllowed !== false) fails.push('historical backtest evidence boundary mismatch');
if (data.historicalBacktest.primaryModel !== 'SEASONAL_NAIVE_12' || data.historicalBacktest.originTargetPairs !== 65 || data.historicalBacktest.results.length !== 3) fails.push('historical backtest primary contract mismatch');
for (const expected of [{h:1,n:24,b:0.251,w:1.1734},{h:3,n:22,b:0.1558,w:1.1554},{h:6,n:19,b:0.1125,w:1.1782}]) {
  const row = data.historicalBacktest.results.find((r) => r.horizonMonths === expected.h);
  if (!row || row.eligibleForecasts !== expected.n || Math.abs(row.biasPct-expected.b)>.0002 || Math.abs(row.wapePct-expected.w)>.0002) fails.push(`${expected.h}M OOS metrics mismatch`);
  // The rolling-origin validator has recomputed the source MAE in VND.
  // Page 8 receives raw VND and only its display renderer converts to VND m.
  const sourceRows = backtest.results.filter((r) =>
    r.horizon_months === expected.h && r.model_id === backtest.primary_model);
  if (!row || sourceRows.length !== 1 || row.modelId !== sourceRows[0].model_id ||
      !Number.isFinite(row.maeVnd) || row.maeVnd < 0 || row.maeVnd !== sourceRows[0].mae_vnd) {
    fails.push(`${expected.h}M Page 8 primary model and MAE (VND) must match the validated horizon source`);
  }
}
if (data.historicalBacktest.approvedClaim !== backtest.approved_claim || data.historicalBacktest.prohibitedClaim !== backtest.prohibited_claim) fails.push('historical backtest claim boundary mismatch');
// The recommendation uses error and bias for separate decisions on a common 1M cohort.
const oneMonthComparators = ['SEASONAL_NAIVE_12', 'LINEAR_TREND_12'].map(model =>
  backtest.results.filter(r => r.horizon_months === 1 && r.model_id === model));
if (oneMonthComparators.some(rows => rows.length !== 1)) {
  fails.push('1M bias comparison requires one row per model');
} else {
  const [seasonal, trend] = oneMonthComparators.map(rows => rows[0]);
  const sameCohort = seasonal.eligible_forecasts === trend.eligible_forecasts &&
    seasonal.eligible_forecasts === 24 && seasonal.actual_total_vnd > 0 &&
    seasonal.actual_total_vnd === trend.actual_total_vnd;
  const validBias = r => r.evidence_class === 'SIMULATED_HISTORICAL_BACKTEST' &&
    Number.isFinite(r.wape_pct) && Number.isFinite(r.forecast_total_vnd) &&
    Math.abs(r.bias_pct - (r.forecast_total_vnd / r.actual_total_vnd - 1) * 100) <= 0.00005;
  if (!sameCohort || ![seasonal, trend].every(validBias) || seasonal.wape_pct >= trend.wape_pct ||
      Math.abs(seasonal.bias_pct) <= Math.abs(trend.bias_pct)) fails.push('1M error-versus-bias comparison lacks support in the simulated source');
}
const src = fs.readFileSync(`${root}/site/app/forecast-page8.tsx`, "utf8");
if (!src.includes('data-backtest-bias="1M"') || !src.includes('lowest WAPE at 1M, 3M and 6M')) fails.push('Page 8 must distinguish WAPE ranking from signed bias');
if (/Board approved/i.test(src)) fails.push("Board approved wording remains");
if (!/Synthetic planning baseline/i.test(src) && !data.forecastVersions.some((r) => /Synthetic planning baseline/i.test(r.notes))) fails.push("synthetic baseline wording missing");
if (!/SIMULATED_HISTORICAL_BACKTEST/.test(src)) fails.push('Page 8 does not surface historical evidence class');
if (!/Live Accuracy Gate/.test(src) || !/OPEN/.test(src)) fails.push('Page 8 live Gate A boundary is not visible');
if (/Lowest WAPE in demo fixture/i.test(src)) fails.push('Page 8 still presents demo fixture as primary accuracy evidence');
for (const key of ['vintages','drivers','decisions']) if (new RegExp(`const ${key}\\s*=\\s*\\[`,'m').test(src)) fails.push(`${key} still hard-coded in TSX`);
if (!data.longRangeOutlook.every(r => r.cash === null)) fails.push('long-range cash is not withheld');
// Recompute FY2026–FY2028 earnings from the governed FY2025 Base and displayed drivers,
// rather than trusting expected/generated cells written by the annual plan builder.
const opening = snapshot.scenarios.BASE;
const [openingRevenue, openingGrossProfit, openingEbitda] = ["REV_NET", "GROSS_PROFIT", "EBITDA_PROXY"].map(key => opening[key]?.unit === "VND bn" ? opening[key].value : undefined);
const [planHeader, ...planRows] = fs.readFileSync(`${root}/data/planning/three_year_operating_plan.csv`, "utf8").trim().split(/\r?\n/).map(line => line.split(","));
const plan = planRows.map(row => Object.fromEntries(planHeader.map((key, index) => [key, row[index]])));
const matches = (actual, expected) => Number.isFinite(actual) && Math.abs(actual - expected) <= 0.000001; // six decimals in VND bn
function driverRate(metric, scenario, unit) {
  const drivers = (data.longRangeDrivers ?? []).filter(row => row.metric === metric);
  const raw = drivers.length === 1 ? drivers[0][scenario] : undefined;
  const value = typeof raw === "string" ? raw.replace("−", "-") : "";
  const pattern = unit === "%" ? /^[+-]?\d+(?:\.\d+)?%$/ : /^[+-]?\d+(?:\.\d+)?pp$/;
  return pattern.test(value) ? Number.parseFloat(value) / 100 : NaN;
}
if (![openingRevenue, openingGrossProfit, openingEbitda].every(Number.isFinite) || openingRevenue <= 0) {
  fails.push("FY2026–FY2028 earnings check requires governed FY2025 Base revenue, gross profit and EBITDA proxy in VND bn");
} else {
  for (const scenario of ["base", "upside", "downside"]) {
    const name = scenario.toUpperCase();
    const growth = driverRate("Revenue Growth", scenario, "%");
    const margin = driverRate("Gross Margin Δ (pp/year)", scenario, "pp");
    const opex = driverRate("OPEX Growth", scenario, "%");
    if (![growth, margin, opex].every(Number.isFinite)) {
      fails.push(`FY2026–FY2028/${name}: missing or invalid Page 8 earnings driver`);
      continue;
    }
    for (const year of [2026, 2027, 2028]) {
      const yearsSinceBase = year - 2025;
      const growthFactor = (1 + growth) ** yearsSinceBase;
      const revenue = openingRevenue * growthFactor;
      const grossProfit = openingGrossProfit * growthFactor + revenue * margin * yearsSinceBase;
      const operatingExpense = (openingGrossProfit - openingEbitda) * (1 + opex) ** yearsSinceBase;
      const ebitda = grossProfit - operatingExpense;
      const planned = plan.filter(row => row.fiscal_year === `FY${year}` && row.scenario === name);
      const rendered = data.longRangeOutlook.filter(row => row.year === String(year) && row.scenario === name);
      for (const [key, expected] of Object.entries({ revenue_vnd: revenue, gross_profit_vnd: grossProfit, opex_vnd: operatingExpense, ebitda_proxy_vnd: ebitda })) {
        if (planned.length !== 1 || !planned[0][key]?.trim() || !matches(Number(planned[0][key]), expected)) {
          fails.push(`FY${year}/${name}: annual plan ${key} does not match the governed Base and Page 8 drivers`);
        }
      }
      if (rendered.length !== 1 || !matches(rendered[0].revenue, revenue) || !matches(rendered[0].ebitda, ebitda)) {
        fails.push(`FY${year}/${name}: Page 8 revenue/EBITDA payload does not match recomputed earnings`);
      }
    }
  }
}
// The independently published annual working-capital table must agree with all nine plan rows.
const daysFields = [
  ["DSO (days)", "dso_days"], ["DIO (days)", "dio_days"],
  ["DPO (days)", "dpo_days"], ["Implied CCC (days)", "ccc_days"],
];
function wholeDays(raw, signed) {
  if (typeof raw === "number") return Number.isSafeInteger(raw) && (signed || raw >= 0) ? raw : null;
  if (typeof raw !== "string") return null;
  const value = raw.replace("−", "-");
  const pattern = signed ? /^-?\d+$/ : /^\d+$/;
  return pattern.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}
const driversByMetric = daysFields.map(([label]) => {
  const rows = (data.longRangeDrivers ?? []).filter(row => row.metric === label);
  if (rows.length !== 1) fails.push(`Page 8: expected exactly one ${label} assumption row`);
  return rows.length === 1 ? rows[0] : null;
});
for (const scenario of ["base", "upside", "downside"]) {
  const name = scenario.toUpperCase();
  const shown = daysFields.map(([label, key], index) => {
    const days = wholeDays(driversByMetric[index]?.[scenario], key === "ccc_days");
    if (days === null) fails.push(`Page 8/${name}: invalid published ${label} assumption`);
    return days;
  });
  const validIdentity = ([dso, dio, dpo, ccc]) => dso + dio - dpo === ccc;
  if (!shown.includes(null) && !validIdentity(shown)) fails.push(`Page 8/${name}: implied CCC must equal DSO + DIO − DPO`);
  for (const year of [2026, 2027, 2028]) {
    const key = `FY${year}/${name}`;
    const rows = plan.filter(row => row.fiscal_year === `FY${year}` && row.scenario === name);
    if (rows.length !== 1) { fails.push(`${key}: expected one governed working-capital plan row`); continue; }
    const source = daysFields.map(([label, field], index) => {
      const days = wholeDays(rows[0][field], field === "ccc_days");
      if (days === null) fails.push(`${key}: invalid governed ${label} days`);
      else if (shown[index] !== null && shown[index] !== days) {
        fails.push(`${key}: Page 8 ${label} ${shown[index]} does not match governed ${days}`);
      }
      return days;
    });
    if (!source.includes(null) && !validIdentity(source)) fails.push(`${key}: governed CCC must equal DSO + DIO − DPO`);
  }
}
if (fails.length) { console.error(fails.join("\n")); process.exit(1); }
console.log("PASS: Page 8 scenarios, OOS backtest, live Gate A and liquidity boundary");
console.log("PASS: Page 8 annual working-capital assumptions (36 governed values and CCC identities)");
