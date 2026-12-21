import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Run: node --test scripts/test_sales_fact_economic_integrity.mjs
const audit = fileURLToPath(new URL('./validate_sales_fact_economic_integrity.mjs', import.meta.url));
const data = fileURLToPath(new URL('../data/finance_model/final_v1/', import.meta.url));
const sales = fs.readFileSync(path.join(data, 'fact_sales.csv'), 'utf8');
const lineId = 'VN000001622'; // Apr FY25, SKU002/CH01

function run(t, replacements = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-physical-unit-audit-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  let input = data;
  if (Object.keys(replacements).length) {
    const rows = sales.split(/\r?\n/);
    const columns = rows[0].split(',');
    const i = rows.findIndex(row => row.startsWith(`${lineId},`));
    assert.ok(i > 0, 'fixture line must exist');
    const cells = rows[i].split(',');
    assert.equal(cells.length, columns.length, 'fixture line contains no embedded commas');
    for (const [field, value] of Object.entries(replacements)) {
      const j = columns.indexOf(field);
      assert.ok(j >= 0, field);
      cells[j] = value;
    }
    rows[i] = cells.join(',');
    input = temp;
    fs.writeFileSync(path.join(input, 'fact_sales.csv'), rows.join('\n'));
    fs.copyFileSync(path.join(data, 'dim_product.csv'), path.join(input, 'dim_product.csv'));
  }
  const output = path.join(temp, 'audit.md');
  const call = spawnSync(process.execPath, [audit, input, output], { encoding: 'utf8' });
  assert.ok(call.stdout, call.error?.message ?? call.stderr);
  const report = JSON.parse(call.stdout);
  const checks = Object.fromEntries(report.checks.map(check => [check.id, check]));
  return { code: call.status, report, checks, markdown: fs.readFileSync(output, 'utf8') };
}

test('pinned sales ledger clears the unit gate with monetary returns present', t => {
  const { code, report, checks, markdown } = run(t);
  assert.equal(code, 0);
  assert.equal(report.status, 'PASS');
  assert.equal(report.rows, 2160);
  assert.equal(checks['SF-02'].status, 'PASS');
  assert.equal(checks['SF-05'].status, 'PASS');
  assert.match(markdown, /Corrected COGS per unit: p50 \*\*VND 17465\.14/);
});

for (const [description, mutation, identityPass] of [
  ['compensating fractional rescale', { UnitsCorrected: '0.06', UnitPriceVND: '3600000000' }, true],
  ['zero units', { UnitsCorrected: '0' }],
  ['reversed units', { UnitsCorrected: '-6000' }],
  ['malformed units', { UnitsCorrected: 'INVALID' }],
  ['nonfinite units', { UnitsCorrected: 'Infinity' }],
  ['nonfinite unit price', { UnitPriceVND: 'Infinity' }],
]) test(`${description} fails the unit gate and withholds unit diagnostics`, t => {
  const { code, report, checks, markdown } = run(t, mutation);
  assert.equal(code, 1);
  assert.equal(report.status, 'FAIL');
  // For the offsetting edit the gross identity really is unchanged, so SF-05 must reject it.
  if (identityPass) assert.equal(checks['SF-01'].status, 'PASS');
  assert.equal(checks['SF-02'].status, 'PASS', 'gross-to-net dollars are unchanged');
  assert.equal(checks['SF-05'].status, 'FAIL');
  assert.match(checks['SF-05'].detail, new RegExp(lineId));
  assert.match(markdown, /Unit-based diagnostics: \*\*withheld\*\*/);
  assert.doesNotMatch(markdown, /Corrected COGS per unit: p50|\| (?:Infinity|-Infinity|NaN) \|$/m);
});

test('a decimal representation of whole units and real zero monetary returns stay valid', t => {
  const {code, checks} = run(t, {
    UnitsCorrected: '6000.0',
    // Reclassify the same monetary deduction from returns to discounts; no quantity change.
    DiscountVND: '9936000', ReturnsVND: '0',
  });
  assert.equal(code, 0);
  assert.equal(checks['SF-02'].status, 'PASS');
  assert.equal(checks['SF-05'].status, 'PASS');
});
