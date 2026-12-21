#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ARCHIVE = path.join(ROOT, 'data', 'financial_statements', 'monthly_income_statement.csv');
const DETAIL = path.join(ROOT, 'data', 'forecast', 'rolling_origin_revenue_backtest.csv');
const SUMMARY = path.join(ROOT, 'data', 'forecast', 'rolling_origin_revenue_backtest_summary.json');
const REPORT = path.join(ROOT, 'reports', 'ROLLING_ORIGIN_FORECAST_BACKTEST_2026-09-08.md');

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i], next = text[i + 1];
    if (quoted) {
      if (ch === '"' && next === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift().map((x) => x.trim());
  return rows.filter((r) => r.some((x) => x !== '')).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const addMonths = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};
const approx = (a, b, tol = 0.0002) => Math.abs(Number(a) - Number(b)) <= tol;
const checks = [];
const add = (name, pass, detail = '') => checks.push({ name, status: pass ? 'PASS' : 'FAIL', detail });

if (![DETAIL, SUMMARY, REPORT].every(fs.existsSync)) {
  console.error('FAIL: rolling-origin outputs are missing; run build_rolling_origin_revenue_backtest.mjs first');
  process.exit(1);
}

const detail = parseCsv(fs.readFileSync(DETAIL, 'utf8'));
const summary = JSON.parse(fs.readFileSync(SUMMARY, 'utf8'));
const report = fs.readFileSync(REPORT, 'utf8');

add('detail row count', detail.length === 195, `rows=${detail.length}`);
add('origin-target pair count', summary.origin_target_pairs === 65 && summary.detail_rows === 195, `${summary.origin_target_pairs}/${summary.detail_rows}`);
add('history window', summary.history_window?.start === '2023-01' && summary.history_window?.end === '2025-12' && summary.history_window?.months === 36, JSON.stringify(summary.history_window));
add('evaluation type', summary.evaluation === 'rolling_origin_out_of_sample', summary.evaluation);
add('primary model pre-specified', summary.primary_model === 'SEASONAL_NAIVE_12', summary.primary_model);
add('Gate A stays open', String(summary.gate_a_status).startsWith('OPEN_') && summary.live_accuracy_claim_allowed === false, summary.gate_a_status);
add('evidence class controlled', summary.evidence_class === 'SIMULATED_HISTORICAL_BACKTEST', summary.evidence_class);
add('claim boundary explicit', /Out-of-sample rolling-origin/i.test(summary.approved_claim ?? '') && /Live company or employer forecast accuracy/i.test(summary.prohibited_claim ?? ''), 'approved/prohibited claims present');

let leakageSafe = true;
let evidenceSafe = true;
for (const r of detail) {
  const horizon = Number(r.horizon_months);
  if (addMonths(r.origin_period, horizon) !== r.target_period) leakageSafe = false;
  if (r.training_end_period !== r.origin_period) leakageSafe = false;
  if (addMonths(r.target_period, -12) !== r.seasonal_reference_period) leakageSafe = false;
  if (r.training_start_period > r.training_end_period || r.training_end_period >= r.target_period) leakageSafe = false;
  if (r.evidence_class !== 'SIMULATED_HISTORICAL_BACKTEST' || r.live_accuracy_claim_allowed !== 'false') evidenceSafe = false;
}
add('time ordering is leakage-safe', leakageSafe, 'training/reference periods precede every target');
add('detail claim boundary', evidenceSafe, 'all rows are simulated historical evidence; live claim false');

// A challenger can keep its row count while silently replacing an observation.
// Separately tie all three models to the complete, same actual cohort within each horizon.
function decimalUnits(raw, places) {
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(raw ?? '');
  if (!match || (match[3]?.length ?? 0) > places) return null;
  const value = BigInt(match[2]) * 10n ** BigInt(places) + BigInt((match[3] ?? '').padEnd(places, '0'));
  return match[1] ? -value : value;
}
const vndCents = raw => decimalUnits(raw, 2);
const absolute = value => value < 0n ? -value : value;

// numerator/denominator are already in the metric's displayed subunit:
// cents for MAE, 1/10000 percentage point for bias and WAPE. At an exact
// halfway case either adjacent displayed value is defensible.
function matchesPublishedRound(raw, numerator, denominator, places) {
  if (denominator === 0n) return raw === null;
  if (!Number.isFinite(raw)) return false;
  const shown = decimalUnits(String(raw), places);
  return shown !== null && 2n * absolute(shown * denominator - numerator) <= absolute(denominator);
}
const archivedActual = new Map();
for (const row of parseCsv(fs.readFileSync(ARCHIVE, 'utf8'))) {
  archivedActual.set(row.period, archivedActual.has(row.period) ? null : vndCents(row.net_revenue_vnd));
}

const expectedCounts = { 1: 24, 3: 22, 6: 19 };
for (const [h, expected] of Object.entries(expectedCounts)) {
  const rows = detail.filter((r) => Number(r.horizon_months) === Number(h));
  const models = ['SEASONAL_NAIVE_12', 'ENSEMBLE_50_50', 'LINEAR_TREND_12'];
  add(`${h}M row count`, rows.length === expected * 3 && models.every((m) => rows.filter((r) => r.model_id === m).length === expected), `rows=${rows.length}`);
  // The released 36-month history starts January 2023; origin 12 is December 2023.
  const pairs = new Map(Array.from({ length: expected }, (_, i) => {
    const origin = addMonths('2023-12', i);
    const target = addMonths(origin, Number(h));
    return [`${origin}/${target}`, target];
  }));
  const actuals = [...pairs.values()].map((target) => archivedActual.get(target));
  const denominator = actuals.some((value) => value == null) ? null : actuals.reduce((total, value) => total + value, 0n);
  const issues = [], arithmeticIssues = [];
  for (const model of models) {
    const seen = new Set();
    let forecastTotal = 0n, absoluteErrorTotal = 0n, validResiduals = true;
    for (const row of rows.filter((row) => row.model_id === model)) {
      const key = `${row.origin_period}/${row.target_period}`;
      if (!pairs.has(key)) issues.push(`${model}: unexpected ${key}`);
      if (seen.has(key)) issues.push(`${model}: duplicate ${key}`);
      seen.add(key);
      const archiveValue = archivedActual.get(row.target_period);
      const actual = vndCents(row.actual_value_vnd);
      if (archiveValue == null || actual === null || actual !== archiveValue) {
        issues.push(`${model} ${key}: actual must equal the same-month archived net revenue`);
      }
      const forecast = vndCents(row.forecast_value_vnd);
      const signedError = forecast === null || actual === null ? null : forecast - actual;
      const recordedError = vndCents(row.error_vnd);
      // The producer rounds F and (unrounded F − A) separately. At a half-cent
      // boundary these two published residuals may differ by one cent, not two.
      if (signedError === null || recordedError === null || absolute(signedError - recordedError) > 1n ||
          absolute(recordedError) !== vndCents(row.abs_error_vnd)) {
        arithmeticIssues.push(`${model} ${key}: residual must equal forecast minus actual within one VND cent, with exact absolute magnitude`);
        validResiduals = false;
      } else {
        forecastTotal += forecast;
        absoluteErrorTotal += absolute(recordedError);
      }
    }
    for (const key of pairs.keys()) if (!seen.has(key)) issues.push(`${model}: missing ${key}`);
    const metrics = summary.results.filter((row) => row.horizon_months === Number(h) && row.model_id === model);
    if (metrics.length !== 1 || metrics[0].eligible_forecasts !== expected ||
        !Number.isFinite(metrics[0].actual_total_vnd) || denominator === null ||
        vndCents(String(metrics[0].actual_total_vnd)) !== denominator) {
      issues.push(`${model}: summary count or actual denominator not tied to the common cohort`);
    }
    if (validResiduals && denominator !== null && metrics.length === 1) {
      const metric = metrics[0];
      if (!Number.isFinite(metric.forecast_total_vnd) || vndCents(String(metric.forecast_total_vnd)) !== forecastTotal) {
        arithmeticIssues.push(`${model}: forecast total must equal the sum of recorded forecasts`);
      }
      if (!matchesPublishedRound(metric.bias_pct, (forecastTotal - denominator) * 1_000_000n, denominator, 4)) {
        arithmeticIssues.push(`${model}: bias_pct must equal summed signed error divided by actual total`);
      }
      if (!matchesPublishedRound(metric.wape_pct, absoluteErrorTotal * 1_000_000n, absolute(denominator), 4)) {
        arithmeticIssues.push(`${model}: wape_pct must equal summed absolute error divided by absolute actual total`);
      }
      if (!matchesPublishedRound(metric.mae_vnd, absoluteErrorTotal, BigInt(expected), 2)) {
        arithmeticIssues.push(`${model}: mae_vnd must equal summed absolute error divided by matched count`);
      }
    }
  }
  add(`${h}M comparable benchmark cohort`, issues.length === 0,
    issues.length ? issues.slice(0, 8).join('; ') : `${expected} unique matched origin-target pairs per model`);
  add(`${h}M benchmark residual arithmetic`, arithmeticIssues.length === 0,
    arithmeticIssues.length ? arithmeticIssues.slice(0, 8).join('; ') : 'signed and absolute residuals, forecast total, bias, WAPE and MAE tie');
}

const expectedPrimary = {
  1: { bias: 0.2510, wape: 1.1734, n: 24 },
  3: { bias: 0.1558, wape: 1.1554, n: 22 },
  6: { bias: 0.1125, wape: 1.1782, n: 19 },
};
for (const [h, exp] of Object.entries(expectedPrimary)) {
  const row = summary.results.find((r) => r.horizon_months === Number(h) && r.model_id === 'SEASONAL_NAIVE_12');
  add(`${h}M primary metrics`, Boolean(row) && row.eligible_forecasts === exp.n && approx(row.bias_pct, exp.bias) && approx(row.wape_pct, exp.wape), row ? `n=${row.eligible_forecasts}; bias=${row.bias_pct}; wape=${row.wape_pct}` : 'missing');
  const challengers = summary.results.filter((r) => r.horizon_months === Number(h) && r.model_id !== 'SEASONAL_NAIVE_12');
  add(`${h}M benchmark wins on WAPE`, Boolean(row) && Number.isFinite(row.wape_pct) && challengers.length === 2 && challengers.every((r) => Number.isFinite(r.wape_pct) && row.wape_pct < r.wape_pct), challengers.map((r) => `${r.model_id}:${r.wape_pct}`).join('; '));
}

add('report states simulated boundary', /SIMULATED_HISTORICAL_BACKTEST/.test(report) && /Gate A therefore remains \*\*OPEN\*\*/.test(report), 'report evidence boundary present');
add('report warns against generalization', /should not be generalized to real FMCG forecast performance/i.test(report), 'synthetic-history caveat present');

const passed = checks.filter((x) => x.status === 'PASS').length;
const status = passed === checks.length ? 'PASS' : 'FAIL';
console.log(JSON.stringify({ status, passed, total: checks.length, checks }, null, 2));
if (status !== 'PASS') process.exit(1);
