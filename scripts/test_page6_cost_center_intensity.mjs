#!/usr/bin/env node
// Build only throwaway fixture copies. Run from a checkout with Node:
// node scripts/test_page6_cost_center_intensity.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = path.join(root, 'scripts/validate_page6_resources.mjs');
const roster = 'data/finance_model/final_v1/fact_opex_headcount.csv';
const dependencies = ['data/finance_model/final_v1/fact_capex.csv', 'site/data/generated/page6-resources.json', 'site/app/resources-page6.tsx'];
const raw = fs.readFileSync(path.join(root, roster), 'utf8');
const [header, ...clean] = raw.trim().split(/\r?\n/).map(line => line.split(','));
const at = name => header.indexOf(name);
const source = (rows, period, center) => {
  const result = rows.find(r => r[at('Period')] === period && r[at('CostCenterKey')] === center);
  assert.ok(result, `missing fixture row ${period}/${center}`);
  return result;
};
const shift = rows => {
  const before = field => rows.filter(row => row[at('Period')] === '2025-02')
    .reduce((sum, row) => sum + Math.round(Number(row[at(field)]) * 100), 0);
  const fixed = ['HeadcountOpen','HeadcountClose','AverageHeadcount','Hires','Exits',
    'PayrollVND','BenefitsVND','BonusVND','NonPayrollOPEXVND','OPEXActualVND','OPEXBudgetVND','OPEXForecastVND'];
  const company = fixed.map(before);
  for (const [center, sign] of [['CC-SALES', 1], ['CC-OPS', -1]]) {
    const row = source(rows, '2025-02', center);
    assert.equal(row[at('AverageSalaryVND')], '9500000');
    assert.equal(Number(row[at('Hires')]), 0);
    assert.equal(Number(row[at('Exits')]), 0);
    for (const f of ['HeadcountOpen','HeadcountClose','AverageHeadcount']) row[at(f)] = String(Number(row[at(f)]) + 3 * sign);
    for (const [f, delta] of [['PayrollVND', 28500000], ['BenefitsVND', 4275000], ['BonusVND', 285000], ['NonPayrollOPEXVND', -33060000]]) {
      const value = Number(row[at(f)]) + sign * delta;
      assert.ok(value >= 0);
      row[at(f)] = value.toFixed(2);
    }
  }
  assert.deepEqual(fixed.map(before), company);
  return rows;
};
const cohort = rows => (period, center) => source(rows, period, center);
const cases = [
  ['canonical (including genuine zero non-payroll)', rows => rows],
  ['reordered source', rows => rows.reverse()],
  ['February same-company roster transfer', shift, /CC-SALES\/Sales stale display.*187\.4 vs 185\.3m/],
  ['duplicate February row', rows => [...rows, cohort(rows)('2025-02','CC-SALES')], /duplicate or malformed planning row 2025-02\/CC-SALES/],
  ['missing February row', rows => rows.filter(r => r !== cohort(rows)('2025-02','CC-SALES')), /missing planning rows 2025-02\/CC-SALES/],
  ['typed blank headcount', rows => { cohort(rows)('2025-02','CC-SALES')[at('AverageHeadcount')] = ''; return rows; }, /invalid monthly headcount and average at 2025-02\/CC-SALES/],
  ['blank expense rather than real zero', rows => { cohort(rows)('2025-01','CC-OPS')[at('NonPayrollOPEXVND')] = ''; return rows; }, /missing or invalid VND expense at 2025-01\/CC-OPS/],
  ['wrong center label', rows => { cohort(rows)('2025-02','CC-SALES')[at('Function')] = 'Marketing'; return rows; }, /duplicate or malformed planning row 2025-02\/CC-SALES/],
];
for (const [name, mutate, error] of cases) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'p6-intensity-'));
  try {
    for (const rel of [roster, ...dependencies]) fs.mkdirSync(path.dirname(path.join(scratch, rel)), { recursive: true });
    for (const rel of dependencies) fs.copyFileSync(path.join(root, rel), path.join(scratch, rel));
    const rows = mutate(clean.map(row => [...row]));
    fs.writeFileSync(path.join(scratch, roster), [header, ...rows].map(row => row.join(',')).join('\n') + '\n');
    const result = spawnSync(process.execPath, [check], { cwd: scratch, encoding: 'utf8' });
    if (error) { assert.equal(result.status, 1, name); assert.match(result.stderr, error, name); }
    else { assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /cost intensity \(60 planning rows\)/, name); }
    console.log(`PASS: ${name}`);
  } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
}
assert.equal(fs.readFileSync(path.join(root, roster), 'utf8'), raw);
console.log(`PASS: Page 6 OPEX intensity regression (${cases.length}/${cases.length})`);
