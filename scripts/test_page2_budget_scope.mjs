#!/usr/bin/env node
// Run from a checkout: node scripts/test_page2_budget_scope.mjs
// All source mutations and generated files are confined to a temporary copy.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'page2-budget-scope-'));
const raw = 'data/finance_model/final_v1';
const budgetFile = `${raw}/fact_budget.csv`;
const packet = 'site/data/generated/page2-performance.json';
const build = 'scripts/build_page2_data.mjs';
const validate = 'scripts/validate_page2_semantics.mjs';
function run(script, expectedError) {
  const result = spawnSync(process.execPath, [script], { cwd: tmp, encoding: 'utf8' });
  if (result.error) throw result.error;
  const detail = result.stdout + result.stderr;
  if (expectedError) {
    assert.notEqual(result.status, 0, detail);
    assert.match(detail, expectedError);
  } else {
    assert.equal(result.status, 0, detail);
  }
}
try {
  for (const f of [build, validate, 'scripts/page2_budget_scope.mjs', 'site/app/performance-page2.tsx',
    ...['fact_sales.csv', 'fact_budget.csv', 'fact_forecast.csv', 'fact_pvm_bridge.csv',
      'fact_opex_headcount.csv', 'dim_forecast_version.csv'].map(file => `${raw}/${file}`)]) {
    mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
    copyFileSync(path.join(repo, f), path.join(tmp, f));
  }

  const budgetPath = path.join(tmp, budgetFile);
  const packetPath = path.join(tmp, packet);
  const [header, ...records] = readFileSync(budgetPath, 'utf8').trimEnd().split(/\r?\n/);
  const col = name => header.split(',').indexOf(name);
  const scope = row => row[col('MonthStart')].startsWith('2025-') &&
    row[col('ScenarioKey')] === 'BUDGET' && row[col('ForecastVersionKey')] === 'FY_BASE';
  const sample = records.map(line => line.split(',')).find(row => scope(row) && row[0] === '2025-04-01');
  assert(sample);
  const setBudget = records => writeFileSync(budgetPath, [header, ...records].join('\n') + '\n');
  const setPacket = data => writeFileSync(packetPath, JSON.stringify(data));

  run(build);
  run(validate);
  const baselineBytes = readFileSync(packetPath);
  assert.deepEqual(baselineBytes, readFileSync(path.join(repo, packet)), 'canonical packet fell out of sync');
  const baseline = JSON.parse(baselineBytes);
  assert.equal(baseline.sourceRows.fact_budget, 720);

  const draft = [...sample];
  draft[col('ForecastVersionKey')] = 'TEST_DRAFT';
  draft[col('BudgetRevenueVND')] = String(Number(draft[col('BudgetRevenueVND')]) + 1);
  const other = [...sample];
  other[col('ScenarioKey')] = 'WHAT_IF';
  setBudget([...records, draft.join(','), other.join(',')]);
  run(build);
  assert.deepEqual(readFileSync(packetPath), baselineBytes, 'excluded rows changed the published packet');
  run(validate);

  // The previous generator could leak a draft into April, the full year and the row tally.
  const mixed = structuredClone(baseline);
  mixed.monthly[3].budget.revenue += 0.279474;
  mixed.monthly[3].budget.cogs += 0.164379;
  mixed.monthly[3].budget.grossProfit += 0.115095;
  mixed.totals.budgetRevenue += 0.279474;
  mixed.sourceRows.fact_budget += 1;
  setPacket(mixed);
  run(validate, /2025-04-01 published budget differs/);
  for (const field of ['cogs', 'grossProfit']) {
    const stale = structuredClone(baseline);
    stale.monthly[3].budget[field] += .001;
    setPacket(stale);
    run(validate, /2025-04-01 published budget differs/);
  }
  for (const key of ['budgetRevenue', 'fact_budget']) {
    const stale = structuredClone(baseline);
    if (key === 'budgetRevenue') stale.totals[key] += .001;
    else stale.sourceRows[key] += 1;
    setPacket(stale);
    run(validate, /published annual revenue, month coverage or approved row count differs/);
  }

  writeFileSync(packetPath, baselineBytes);
  setBudget([...records, sample.join(',')]);
  run(build, /duplicate approved key/);
  run(validate, /duplicate approved key/);
  assert.deepEqual(readFileSync(packetPath), baselineBytes, 'failed build replaced last valid packet');
  setBudget(records.filter(line => line !== sample.join(',')));
  run(build, /actual key has no approved budget match/);
  run(validate, /actual key has no approved budget match/);

  const badCogs = [...sample];
  badCogs[col('BudgetCOGSVND')] = '';
  setBudget(records.map(line => line === sample.join(',') ? badCogs.join(',') : line));
  run(build, /blank or invalid revenue\/COGS/);
  run(validate, /blank or invalid revenue\/COGS/);

  // A simulated reapproved unit-rate budget can flip the variance without changing fact grain.
  setBudget(records.map(line => {
    const row = line.split(',');
    if (scope(row)) {
      for (const field of ['BudgetRevenueVND', 'BudgetCOGSVND', 'BudgetTradeSpendVND']) {
        row[col(field)] = (Number(row[col(field)]) * .92).toFixed(2);
      }
    }
    return row.join(',');
  }));
  run(build);
  run(validate);
  const replan = JSON.parse(readFileSync(packetPath, 'utf8'));
  assert.equal(replan.sourceRows.fact_budget, 720);
  assert.equal(replan.totals.budgetRevenue, 77.832984);
  assert(replan.totals.actualRevenue > replan.totals.budgetRevenue);
  assert.equal(replan.totals.actualRevenue, baseline.totals.actualRevenue);
  assert.equal(replan.totals.forecastRevenue, baseline.totals.forecastRevenue);
  assert.deepEqual(replan.pvm, baseline.pvm);

  console.log('PASS: Page 2 approved budget baseline, excluded scenarios/vintages, stale published packet, duplicate/missing/invalid source and reapproved plan');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
