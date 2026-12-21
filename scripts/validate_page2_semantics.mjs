#!/usr/bin/env node
import fs from 'node:fs';
import { selectPage2Budget } from './page2_budget_scope.mjs';
const root = process.cwd();
const d = JSON.parse(fs.readFileSync(`${root}/site/data/generated/page2-performance.json`, 'utf8'));
const actual = d.totals;
const ebitda = Number(actual.actualGrossProfit) - Number(actual.opexActual);
if (Math.abs(ebitda - 12.13454) > .00001) { console.error(`Actual EBITDA Proxy mismatch: ${ebitda}`); process.exit(1); }
const source = fs.readFileSync(`${root}/site/app/performance-page2.tsx`, 'utf8');
if (!source.includes('actual: annualActual.ebitdaProxy') || !source.includes('annualActual.ebitdaProxy / annualActual.revenue')) { console.error('Page 2 comparator is not Actual-derived'); process.exit(1); }
// FY2025 uses exactly one governed frozen Base vintage per target month.
function requireForecast(condition, message) {
  if (!condition) { console.error(`Page 2 FY2025 forecast: ${message}`); process.exit(1); }
}
function csv(relative) {
  const [header, ...rows] = fs.readFileSync(`${root}/data/finance_model/final_v1/${relative}`, 'utf8').trim().split(/\r?\n/).map(line => line.split(','));
  return rows.map(row => Object.fromEntries(header.map((field, i) => [field, row[i]])));
}
const sales = csv('fact_sales.csv');
const budgetSource = selectPage2Budget(csv('fact_budget.csv'), sales);
const forecast = csv('fact_forecast.csv').filter(row => row.ScenarioKey === 'BASE' && row.TargetMonth?.startsWith('2025-'));
const versions = csv('dim_forecast_version.csv');
const coverage = new Map(Array.from({ length: 12 }, (_, i) => [`2025-${String(i + 1).padStart(2, '0')}-01`, []]));
for (const row of forecast) {
  requireForecast(coverage.has(row.TargetMonth), `unexpected target ${row.TargetMonth}`);
  coverage.get(row.TargetMonth).push(row);
}
const isoDay = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};
const amount = value => /^-?\d+(?:\.\d+)?$/.test(value ?? '') && Number.isFinite(Number(value));
const bn = value => Number((value / 1e9).toFixed(6));

// Compare the published budget packet to the approved source, not to the
// generator's timestamp. An old packet that included drafts must not pass.
const budgetMonths = new Map([...coverage.keys()].map(month => [month, { revenue: 0, cogs: 0 }]));
let annualBudget = 0;
for (const row of budgetSource) {
  const month = budgetMonths.get(row.MonthStart);
  month.revenue += Number(row.BudgetRevenueVND);
  month.cogs += Number(row.BudgetCOGSVND);
  annualBudget += Number(row.BudgetRevenueVND);
}
for (const [month, { revenue, cogs }] of budgetMonths) {
  const matches = d.monthly.filter(row => row.month === month.slice(0, 7));
  if (matches.length !== 1 || matches[0].budget?.revenue !== bn(revenue) ||
      matches[0].budget?.cogs !== bn(cogs) || matches[0].budget?.grossProfit !== bn(revenue - cogs)) {
    throw new Error(`Page 2 FY2025 BUDGET/FY_BASE: ${month} published budget differs from approved revenue/COGS/gross profit`);
  }
}
if (d.monthly.length !== budgetMonths.size || d.sourceRows?.fact_budget !== budgetSource.length ||
    actual.budgetRevenue !== bn(annualBudget)) {
  throw new Error('Page 2 FY2025 BUDGET/FY_BASE: published annual revenue, month coverage or approved row count differs from source');
}
console.log('PASS: Page 2 FY2025 BUDGET/FY_BASE approved keys and published budget tie');
let annualRevenue = 0;
for (const [target, rows] of coverage) {
  const keys = new Set(rows.map(row => row.ForecastVersionKey));
  requireForecast(keys.size === 1, `${target}: expected one Base vintage, found ${keys.size}`);
  const [key] = keys;
  const version = versions.filter(row => row.ForecastVersionKey === key);
  requireForecast(key && version.length === 1 && version[0].TargetMonth === target && version[0].Status === 'FROZEN' && version[0].Eligibility === 'true' && isoDay(version[0].SnapshotDate), `${target}: no matching governed frozen eligible vintage`);
  let revenue = 0, cogs = 0;
  const combinations = new Set();
  for (const row of rows) {
    const combination = JSON.stringify([row.SKUKey, row.ChannelKey]);
    requireForecast(row.SKUKey && row.ChannelKey && !combinations.has(combination), `${target}: blank or duplicate SKU/channel ${combination}`);
    combinations.add(combination);
    requireForecast(row.SnapshotDate === version[0].SnapshotDate && isoDay(row.ActualAvailabilityDate) && row.SnapshotDate < row.ActualAvailabilityDate && row.Status === 'FROZEN' && row.Approved === 'true' && row.Eligibility === 'true', `${target}/${key}: invalid date, freeze, approval or eligibility`);
    requireForecast(amount(row.ForecastRevenueVND) && amount(row.ForecastCOGSVND), `${target}/${key}: blank or invalid forecast revenue/COGS for ${combination}`);
    revenue += Number(row.ForecastRevenueVND);
    cogs += Number(row.ForecastCOGSVND);
  }
  const displayed = d.monthly.filter(row => row.month === target.slice(0, 7));
  requireForecast(displayed.length === 1 && displayed[0].forecast?.revenue === bn(revenue) && displayed[0].forecast?.cogs === bn(cogs) && displayed[0].forecast?.grossProfit === bn(revenue - cogs), `${target}: published forecast differs from the frozen source totals`);
  annualRevenue += revenue;
}
requireForecast(d.monthly.length === coverage.size && actual.forecastRevenue === bn(annualRevenue), 'published period coverage or annual Base revenue differs from the frozen source');

// Page 2's packet also drives the Page 3 chain. A bridge that adds to the
// right total can still assign the movement to the wrong driver.
const pvmFail = message => { console.error(`Page 2/3 FY2025 PVM: ${message}`); process.exit(1); };
const pvmPeriods = ['2024-12-01', ...coverage.keys()];
const pvmSales = new Map(pvmPeriods.map(period => [period, new Map()]));
for (const row of sales) {
  const period = pvmSales.get(row.MonthStart);
  if (!period) continue;
  const key = JSON.stringify([row.SKUKey, row.ChannelKey]);
  const units = Number(row.UnitsCorrected);
  const net = Number(row.NetRevenueVND);
  if (!row.SKUKey || !row.ChannelKey || period.has(key) ||
      !amount(row.UnitsCorrected) || !Number.isSafeInteger(units) || units <= 0 || !amount(row.NetRevenueVND) || net < 0) {
    pvmFail(`${row.MonthStart}: expected one row per SKU/channel with positive units and nonnegative net revenue; invalid ${key}`);
  }
  period.set(key, { units, net });
}
if (!Array.isArray(d.pvm) || d.pvm.length !== 12) pvmFail('expected twelve published monthly bridges');
const pvmMatches = (value, expectedVnd, sourceRoundingVnd = 0) => Number.isFinite(value) &&
  value === bn(value * 1e9) && Math.abs(value * 1e9 - expectedVnd) <= 500 + sourceRoundingVnd + 0.0001;
for (const [index, currentPeriod] of pvmPeriods.slice(1).entries()) {
  const prior = pvmSales.get(pvmPeriods[index]);
  const current = pvmSales.get(currentPeriod);
  const month = currentPeriod.slice(0, 7);
  if (!prior.size || current.size !== prior.size || [...current.keys()].some(key => !prior.has(key))) {
    pvmFail(`${month}: expected the same SKU/channel keys in current and prior months for the archived matched-scope bridge`);
  }
  let baseNet = 0, currentNet = 0;
  // Net price and volume use prior bases; MIX_RESIDUAL is the finite
  // price × volume interaction here, not a portfolio mix or isolated GTN effect.
  const expected = { PRICE: 0, VOLUME: 0, MIX_RESIDUAL: 0, NEW_DISCONTINUED: 0, GTN_LEAKAGE: 0 };
  for (const [key, now] of current) {
    const before = prior.get(key);
    const priorPrice = before.net / before.units;
    const priceChange = now.net / now.units - priorPrice;
    const unitChange = now.units - before.units;
    baseNet += before.net;
    currentNet += now.net;
    expected.PRICE += priceChange * before.units;
    expected.VOLUME += unitChange * priorPrice;
    expected.MIX_RESIDUAL += priceChange * unitChange;
  }
  const published = d.pvm[index];
  if (published?.month !== month || ![pvmMatches(published.baseRevenue, baseNet),
      pvmMatches(published.currentRevenue, currentNet), pvmMatches(published.delta, currentNet - baseNet)].every(Boolean)) {
    pvmFail(`${month}: bridge endpoints differ from the source net revenue`);
  }
  if (!Array.isArray(published.components) || published.components.length !== Object.keys(expected).length) {
    pvmFail(`${month}: expected five driver fields`);
  }
  for (const [component, value] of Object.entries(expected)) {
    const rows = published.components.filter(row => row?.component === component);
    // The archived driver rows round per key to cent-VND; the site rounds the aggregate to 1,000 VND.
    if (rows.length !== 1 || !pvmMatches(rows[0].amount, value, current.size * 0.005)) {
      pvmFail(`${month}/${component}: published driver differs from the sales-ledger amount at displayed precision`);
    }
  }
}
console.log('PASS: Page 2/3 FY2025 price and volume drivers tied to the same sales ledger');

// The pinned December fixture has different closing and average headcounts across five cost centers.
const decemberOpex = csv('fact_opex_headcount.csv').filter(row => row.Period === '2025-12');
const decemberKeys = new Set(decemberOpex.map(row => JSON.stringify([row.CompanyKey, row.CostCenterKey])));
const failHeadcount = message => { console.error(`Page 2 Dec 2025 headcount: ${message}`); process.exit(1); };
if (decemberOpex.length !== 5 || decemberKeys.size !== 5 || decemberOpex.some(row => !row.CompanyKey || !row.CostCenterKey || !amount(row.HeadcountClose) || !Number.isSafeInteger(Number(row.HeadcountClose)) || Number(row.HeadcountClose) < 0 || !amount(row.AverageHeadcount) || Number(row.AverageHeadcount) < 0)) failHeadcount('expected five distinct cost centers with valid closing and average observations');
const closing = decemberOpex.reduce((sum, row) => sum + Number(row.HeadcountClose), 0);
const average = decemberOpex.reduce((sum, row) => sum + Number(row.AverageHeadcount), 0);
const publishedDecember = d.monthly.filter(row => row.month === '2025-12');
if (closing === average || publishedDecember.length !== 1 || publishedDecember[0].actual?.headcountClose !== closing || publishedDecember[0].actual?.headcount !== average) failHeadcount(`expected distinct source-derived closing ${closing} and average ${average}`);
console.log('PASS: Page 2 December closing and average modeled headcount');

console.log('PASS: Page 2 Actual EBITDA Proxy and frozen FY2025 Base forecast semantics');
