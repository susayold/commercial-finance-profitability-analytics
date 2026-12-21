import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Run: node --test scripts/test_rolling_origin_revenue_source_gate.mjs
const builder = fileURLToPath(new URL('./build_rolling_origin_revenue_backtest.mjs', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));
const income = 'data/financial_statements/monthly_income_statement.csv';
const sales = 'data/operating_inputs/sales_fact.csv';
const originals = Object.fromEntries([income, sales].map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
const summary = 'data/forecast/rolling_origin_revenue_backtest_summary.json';

function modify(file, edit) {
  const [head, ...lines] = originals[file].trimEnd().split(/\r?\n/);
  const columns = head.split(',');
  const rows = lines.map((line) => {
    const values = line.split(',');
    assert.equal(values.length, columns.length, 'the released synthetic fixture uses flat CSV fields');
    return Object.fromEntries(columns.map((key, i) => [key, values[i]]));
  });
  return [file, [head, ...edit(rows).map((row) => columns.map((key) => row[key]).join(','))].join('\n') + '\n'];
}
function copyWith(file, field, match, edit) {
  return modify(file, (rows) => {
    const row = rows.find((r) => r[field] === match);
    assert.ok(row, `${file}/${match} is a real released fixture`);
    edit(row);
    return rows;
  });
}
function run(t, edits = []) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-archived-revenue-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  for (const [file, content] of Object.entries({ ...originals, ...Object.fromEntries(edits) })) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  const call = spawnSync(process.execPath, [builder], { cwd: temp, encoding: 'utf8' });
  assert.ifError(call.error);
  assert.equal(call.signal, null);
  return { ...call, temp };
}
function withheld(t, edits, error) {
  const call = run(t, edits);
  assert.equal(call.status, 1, call.stdout + call.stderr);
  assert.match(call.stderr, error);
  for (const output of ['data/forecast', 'reports']) assert.equal(fs.existsSync(path.join(call.temp, output)), false);
}

test('exact original source yields all 195 forecast rows and unchanged published summary', (t) => {
  const call = run(t);
  assert.equal(call.status, 0, call.stderr);
  const detail = fs.readFileSync(path.join(call.temp, 'data/forecast/rolling_origin_revenue_backtest.csv'), 'utf8');
  assert.equal(detail.trimEnd().split(/\r?\n/).length - 1, 195);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(call.temp, summary), 'utf8')),
    JSON.parse(fs.readFileSync(path.join(root, summary), 'utf8')));
});
test('VND 50m revenue rephased Dec to Apr cannot hide behind unchanged annual totals and WAPE', (t) => {
  const edit = modify(income, (rows) => rows.map((r) => {
    const delta = { '2025-04': 50_000_000n, '2025-12': -50_000_000n }[r.period];
    return delta ? { ...r, net_revenue_vnd: String(BigInt(r.net_revenue_vnd) + delta) } : r;
  }));
  withheld(t, [edit], /2025-04\/net_revenue_vnd: archive VND 1083589497\.00 != same-month sales_fact VND 1033589497\.00/);
});
test('offsetting discount and return changes leave the gross-to-net equation but break raw source parity', (t) => {
  const edit = copyWith(income, 'period', '2025-04', (r) => {
    r.invoice_discounts_vnd = String(BigInt(r.invoice_discounts_vnd) + 5_000_000n);
    r.returns_vnd = String(BigInt(r.returns_vnd) - 5_000_000n);
  });
  withheld(t, [edit], /2025-04\/invoice_discounts_vnd: .*same-month sales_fact/);
});
test('archive net revenue cannot drift by even one cent', (t) => {
  const edit = copyWith(income, 'period', '2025-12', (r) => { r.net_revenue_vnd += '.01'; });
  withheld(t, [edit], /2025-12\/net_revenue_vnd: archive VND 1137824228\.01 != same-month sales_fact VND 1137824228\.00/);
});
test('blank contra revenue is not zero in this fixture', (t) => {
  const edit = copyWith(income, 'period', '2025-12', (r) => { r.rebates_vnd = ''; });
  withheld(t, [edit], /2025-12\/rebates_vnd: expected a signed VND amount/);
});
test('valid numeric zero with decimals preserves the archived rebate and voucher fields', (t) => {
  const edit = copyWith(income, 'period', '2025-12', (r) => { r.rebates_vnd = '0.00'; r.voucher_support_vnd = '0.0'; });
  const call = run(t, [edit]);
  assert.equal(call.status, 0, call.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(call.temp, summary), 'utf8')),
    JSON.parse(fs.readFileSync(path.join(root, summary), 'utf8')));
});
test('a duplicated archive month fails even with 36 rows', (t) => {
  const edit = copyWith(income, 'period', '2025-12', (r) => { r.period = '2025-11'; });
  withheld(t, [edit], /2025-11: invalid or duplicate archive month/);
});
test('a missing archive month cannot form a shorter forecast history', (t) => {
  const edit = modify(income, (rows) => rows.filter((r) => r.period !== '2025-11'));
  withheld(t, [edit], /2025-11: missing archive month/);
});
test('a missing source month cannot be treated as zero sales', (t) => {
  const edit = modify(sales, (rows) => rows.filter((r) => r.month !== '2025-11-01'));
  withheld(t, [edit], /2025-11: missing sales month/);
});
test('duplicate sales identity fails even with the same amounts and row count', (t) => {
  const edit = copyWith(sales, 'line_id', 'LINE000000002', (r) => { r.line_id = 'LINE000000001'; });
  withheld(t, [edit], /2023-01\/LINE000000001: blank or duplicate sales line ID/);
});
test('sale moved between source month keys but with original date is withheld', (t) => {
  const edit = copyWith(sales, 'line_id', 'LINE000000001', (r) => { r.month = '2023-02-01'; });
  withheld(t, [edit], /2023-02\/LINE000000001: sales date and month must belong/);
});
test('matched raw and archived net changes cannot hide a broken monthly gross-to-net equation', (t) => {
  const sourceEdit = copyWith(sales, 'line_id', 'LINE000000001', (r) => { r.net_sales = String(BigInt(r.net_sales) + 1n); });
  const statementEdit = copyWith(income, 'period', '2023-01', (r) => { r.net_revenue_vnd = String(BigInt(r.net_revenue_vnd) + 1n); });
  withheld(t, [sourceEdit, statementEdit], /2023-01: net sales do not equal gross less discounts and returns/);
});

const backtestValidator = fileURLToPath(new URL('./validate_rolling_origin_revenue_backtest.mjs', import.meta.url));
const detailPath = 'data/forecast/rolling_origin_revenue_backtest.csv';
function validateBenchmark(call) {
  assert.equal(call.status, 0, call.stderr);
  const verify = spawnSync(process.execPath, [backtestValidator], { cwd: call.temp, encoding: 'utf8' });
  assert.ifError(verify.error);
  assert.equal(verify.signal, null);
  return { exit: verify.status, ...JSON.parse(verify.stdout) };
}
function changeDetail(call, mutate) {
  const file = path.join(call.temp, detailPath);
  const [header, ...data] = fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/);
  const columns = header.split(',');
  const rows = data.map((line) => {
    const values = line.split(',');
    assert.equal(values.length, columns.length);
    return Object.fromEntries(columns.map((key, i) => [key, values[i]]));
  });
  const changed = mutate(rows);
  fs.writeFileSync(file, [header, ...changed.map((row) => columns.map((key) => row[key]).join(',')), ''].join('\n'));
}
const trend6 = (row, month) => row.horizon_months === '6' && row.model_id === 'LINEAR_TREND_12' && row.target_period === month;
const cohort = (results, horizon) => results.checks.find((row) => row.name === `${horizon}M comparable benchmark cohort`);
function expectBenchmarkHold(call, reason) {
  const result = validateBenchmark(call);
  assert.equal(result.exit, 1);
  assert.equal(cohort(result, 6).status, 'FAIL');
  assert.match(cohort(result, 6).detail, reason);
  assert.equal(cohort(result, 1).status, 'PASS');
  assert.equal(cohort(result, 3).status, 'PASS');
}
test('all benchmark models use complete matched observations; detail row order is immaterial', (t) => {
  const call = run(t);
  const first = validateBenchmark(call);
  assert.equal(first.exit, 0);
  assert.deepEqual([1, 3, 6].map(h => cohort(first, h).status), ['PASS', 'PASS', 'PASS']);
  changeDetail(call, (rows) => rows.reverse());
  assert.equal(validateBenchmark(call).exit, 0);
});
test('same-length 6M challenger tape replacing December with November is not comparable', (t) => {
  const call = run(t);
  changeDetail(call, (rows) => {
    const replacement = rows.find(r => trend6(r, '2025-11'));
    assert.ok(replacement);
    return rows.map(r => trend6(r, '2025-12') ? replacement : r);
  });
  expectBenchmarkHold(call, /duplicate 2025-05\/2025-11; .*missing 2025-06\/2025-12/);
});
test('dates can be ordered but shift the 6M model out of the eligible origin window', (t) => {
  const call = run(t);
  changeDetail(call, (rows) => rows.map(r => trend6(r, '2024-06') ? { ...r, origin_period: '2023-11',
    target_period: '2024-05', training_start_period: '2022-12', training_end_period: '2023-11',
    seasonal_reference_period: '2023-05' } : r));
  expectBenchmarkHold(call, /unexpected 2023-11\/2024-05/);
});
test('same dates and count cannot mix a different actual or a missing actual', (t) => {
  const call = run(t);
  changeDetail(call, rows => rows.map(r => trend6(r, '2025-12') ?
    { ...r, actual_value_vnd: String(Number(r.actual_value_vnd) + 1_000_000) } : r));
  expectBenchmarkHold(call, /2025-06\/2025-12: actual must equal the same-month archived net revenue/);
  changeDetail(call, rows => rows.map(r => trend6(r, '2025-12') ? { ...r, actual_value_vnd: '' } : r));
  expectBenchmarkHold(call, /2025-06\/2025-12: actual must equal the same-month archived net revenue/);
});
test('a stale challenger actual-total denominator is held even with unchanged valid date pairs and WAPE', (t) => {
  const call = run(t);
  const file = path.join(call.temp, summary);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const row = json.results.find(r => r.horizon_months === 6 && r.model_id === 'LINEAR_TREND_12');
  row.actual_total_vnd -= 7_244_531;
  fs.writeFileSync(file, JSON.stringify(json));
  expectBenchmarkHold(call, /LINEAR_TREND_12: summary count or actual denominator not tied/);
});
test('explicit zero from the same archived month remains an observed target in all horizons', (t) => {
  // A synthetic full-credit December source replay, not actuals for the published benchmark.
  const sourceEdit = modify(sales, rows => rows.map(r => r.month === '2025-12-01'
    ? { ...r, returns: String(BigInt(r.returns) + BigInt(r.net_sales)), net_sales: '0' } : r));
  const archiveEdit = copyWith(income, 'period', '2025-12', r => {
    r.returns_vnd = String(BigInt(r.returns_vnd) + BigInt(r.net_revenue_vnd));
    r.net_revenue_vnd = '0';
  });
  const call = run(t, [sourceEdit, archiveEdit]);
  const result = validateBenchmark(call);
  assert.equal(result.exit, 1, 'the published historical accuracy pins do not change');
  assert.deepEqual([1, 3, 6].map(h => cohort(result, h).status), ['PASS', 'PASS', 'PASS']);
  assert.deepEqual([1, 3, 6].map(h => residuals(result, h).status), ['PASS', 'PASS', 'PASS']);
  assert.equal(result.checks.find(row => row.name === '6M primary metrics').status, 'FAIL');
});

const residuals = (result, horizon) =>
  result.checks.find(row => row.name === `${horizon}M benchmark residual arithmetic`);
const trend = (row, horizon, month) => row.horizon_months === String(horizon) &&
  row.model_id === 'LINEAR_TREND_12' && row.target_period === month;
function changeMetric(call, horizon, edit) {
  const file = path.join(call.temp, summary);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const row = json.results.find(r => r.horizon_months === horizon && r.model_id === 'LINEAR_TREND_12');
  assert.ok(row);
  edit(row);
  fs.writeFileSync(file, JSON.stringify(json));
}
function expectArithmeticHold(call, horizon, reason) {
  const result = validateBenchmark(call);
  assert.equal(result.exit, 1);
  assert.deepEqual([1, 3, 6].map(h => cohort(result, h).status), ['PASS', 'PASS', 'PASS']);
  assert.equal(residuals(result, horizon).status, 'FAIL');
  assert.match(residuals(result, horizon).detail, reason);
  for (const h of [1, 3, 6].filter(h => h !== horizon)) assert.equal(residuals(result, h).status, 'PASS');
}
test('the actual 1M trend residuals reject a WAPE built on only the final target denominator', (t) => {
  const call = run(t);
  const baseline = validateBenchmark(call);
  assert.equal(baseline.exit, 0);
  assert.deepEqual([1, 3, 6].map(h => residuals(baseline, h).status), ['PASS', 'PASS', 'PASS']);
  changeMetric(call, 1, r => {
    assert.equal(r.wape_pct, 5.8437);
    r.wape_pct = 129.3679;
  });
  expectArithmeticHold(call, 1, /LINEAR_TREND_12: wape_pct must equal summed absolute error/);
});
test('forecast total and bias must tie to detail even when changed together', (t) => {
  const call = run(t);
  changeMetric(call, 3, r => {
    r.forecast_total_vnd += 25_000_000;
    r.bias_pct = Number(((r.forecast_total_vnd - r.actual_total_vnd) / r.actual_total_vnd * 100).toFixed(4));
  });
  expectArithmeticHold(call, 3, /forecast total must equal the sum of recorded forecasts; .*bias_pct must equal summed signed error/);
});
test('flipping only a signed residual or changing its absolute cost breaks the 6M arithmetic', (t) => {
  const call = run(t);
  changeDetail(call, rows => rows.map(r => trend(r, 6, '2025-12')
    ? { ...r, error_vnd: String(-Number(r.error_vnd)) } : r));
  expectArithmeticHold(call, 6, /LINEAR_TREND_12 2025-06\/2025-12: residual must equal forecast minus actual/);
  changeDetail(call, rows => rows.map(r => trend(r, 6, '2025-12')
    ? { ...r, error_vnd: String(-Number(r.error_vnd)), abs_error_vnd: '' } : r));
  expectArithmeticHold(call, 6, /LINEAR_TREND_12 2025-06\/2025-12: residual must equal forecast minus actual/);
});
test('MAE rounding is held independently even when WAPE and cohort still tie', (t) => {
  const call = run(t);
  changeMetric(call, 3, r => { r.mae_vnd += 0.01; });
  expectArithmeticHold(call, 3, /LINEAR_TREND_12: mae_vnd must equal summed absolute error/);
});
test('a genuine observed zero residual is not missing when all metrics are rebuilt', (t) => {
  const call = run(t);
  let oldForecast, actual, absError;
  changeDetail(call, rows => rows.map(r => {
    if (!trend(r, 6, '2025-12')) return r;
    [oldForecast, actual, absError] = [Number(r.forecast_value_vnd), Number(r.actual_value_vnd), Number(r.abs_error_vnd)];
    assert.ok(absError > 0);
    return { ...r, forecast_value_vnd: r.actual_value_vnd, error_vnd: '0.00', abs_error_vnd: '0' };
  }));
  const detail = fs.readFileSync(path.join(call.temp, detailPath), 'utf8').trimEnd().split(/\r?\n/).slice(1);
  const sumAbs = detail.map(line => line.split(',')).filter(row => row[2] === '6' && row[3] === 'LINEAR_TREND_12')
    .reduce((total, row) => total + Number(row[11]), 0);
  changeMetric(call, 6, r => {
    r.forecast_total_vnd = Number((r.forecast_total_vnd - oldForecast + actual).toFixed(2));
    r.bias_pct = Number(((r.forecast_total_vnd - r.actual_total_vnd) / r.actual_total_vnd * 100).toFixed(4));
    r.wape_pct = Number((sumAbs / r.actual_total_vnd * 100).toFixed(4));
    r.mae_vnd = Number((sumAbs / r.eligible_forecasts).toFixed(2));
  });
  const result = validateBenchmark(call);
  assert.equal(result.exit, 0);
  assert.equal(residuals(result, 6).status, 'PASS');
});
test('the authored half-cent projection is valid; two cents of residual drift is not', (t) => {
  const addVnd345 = amount => `${BigInt(amount) + 3n}.45`;
  let edited = 0;
  const raw = modify(sales, rows => rows.map(r => {
    if (r.month !== '2025-02-01' || edited) return r;
    edited += 1;
    return { ...r, gross_sales: addVnd345(r.gross_sales), net_sales: addVnd345(r.net_sales) };
  }));
  assert.equal(edited, 1);
  const archived = copyWith(income, 'period', '2025-02', r => {
    r.gross_sales_vnd = addVnd345(r.gross_sales_vnd);
    r.net_revenue_vnd = addVnd345(r.net_revenue_vnd);
  });
  const call = run(t, [raw, archived]);
  const result = validateBenchmark(call);
  assert.equal(result.exit, 0);
  assert.deepEqual([1, 3, 6].map(h => residuals(result, h).status), ['PASS', 'PASS', 'PASS']);
  changeDetail(call, rows => rows.map(r => {
    if (!trend(r, 1, '2025-12')) return r;
    assert.equal(r.forecast_value_vnd, '1051282507.88');
    assert.equal(r.actual_value_vnd, '1137824228');
    assert.equal(r.error_vnd, '-86541720.13'); // Exact raw trend is 1051282507.875 before cent rounding.
    assert.equal(r.abs_error_vnd, '86541720.13');
    return { ...r, error_vnd: '-86541720.14', abs_error_vnd: '86541720.14' };
  }));
  expectArithmeticHold(call, 1, /LINEAR_TREND_12 2025-11\/2025-12: residual must equal forecast minus actual within one VND cent/);
});
