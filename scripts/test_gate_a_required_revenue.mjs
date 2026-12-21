#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const local = name => fileURLToPath(new URL(`./${name}.mjs`, import.meta.url));
const validators = [process.argv[2] ?? local('validate_gate_a_intake_contract'),
  process.argv[3] ?? local('build_live_forecast_accuracy_report')];
const fields = fs.readFileSync(new URL('../data/forecast_snapshot_gate_a_intake_template.csv', import.meta.url), 'utf8').trim().split(',');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-gate-a-amounts-'));
// Synthetic acceptance data only; .invalid endpoints are never contacted.
const fixture = {
  snapshot_id: 'SCRATCH_ONLY', forecast_version_id: 'TEST_FROZEN', source_model_version: 'test-v1',
  forecast_created_at: '2025-01-10T09:00:00+07:00', forecast_cutoff_at: '2025-01-14T17:00:00+07:00',
  actual_period_close_date: '2025-02-28', actual_available_at: '2025-03-05T10:00:00+07:00',
  snapshot_status: 'FROZEN', evidence_class: 'LIVE_INTERNAL', company_id: 'TEST', brand_id: 'TEST',
  target_period: '2025-02', channel_id: 'TEST', forecast_revenue_vnd: '110000000', actual_revenue_vnd: '100000000',
  approver_name: 'Synthetic fixture only', approver_role: 'None', approval_reference: 'NO_ACTUAL_APPROVAL',
  source_system: 'Test only', source_export_uri: 'https://example.invalid/forecast', actuals_source_uri: 'https://example.invalid/actual',
  gate_a_eligible: 'YES', exclusion_reason: '', mapping_note: 'Synthetic live-path regression only', sha256: '0'.repeat(64),
};
const actual = 'actual_revenue_vnd';
const forecast = 'forecast_revenue_vnd';
const cases = [
  ['empty actual paired with valid other row', actual, '', null],
  ['only spaces in actual', actual, '   ', null],
  ['empty forecast paired with valid other row', forecast, '', null],
  ['literal null', actual, 'null', null],
  ['grouped amount', actual, '100,000,000', null],
  ['hex is not a VND decimal', actual, '0x5f5e100', null],
  ['negative amount', actual, '-1', null],
  ['non-finite amount', actual, '1e999', null],
  ['underflow is not true zero', actual, '1e-999', null],
  ['literal actual zero', actual, '0', 1.1],
  ['literal forecast zero', forecast, '0', 0.5],
  ['ordinary finite decimal', actual, '100000000.25', 9999999.75 / 200000000.25],
  ['finite decimal exponent', actual, '1e8', 0.05],
];
const csv = value => /[,"]/.test(value) ? '"'+value.replaceAll('"','""')+'"' : value;
try {
  const input = path.join(directory, 'input.csv');
  const output = path.join(directory, 'output.md');
  for (const [label, field, value, wape] of cases) {
    const rows = [{ ...fixture, [field]: value }, { ...fixture, channel_id: 'OTHER', forecast_revenue_vnd: '100000000' }];
    const body = rows.map(row => fields.map(key => csv(row[key])).join(',')).join('\n');
    fs.writeFileSync(input, `${fields.join(',')}\n${body}\n`);
    for (const [i, entry] of validators.entries()) {
      const child = spawnSync(process.execPath, [entry, input, output, '--mode=live'], { encoding: 'utf8' });
      assert.equal(child.status, wape === null ? 1 : 0, `${label} / ${entry}: ${child.stderr || child.error?.message}`);
      const diagnostics = JSON.parse(child.stderr);
      const report = fs.readFileSync(output, 'utf8');
      if (wape === null) {
        assert.equal(diagnostics.status, 'FAIL', label);
        assert.match(report, new RegExp(`data row 1: ${field} must be an explicit`), label);
        assert.doesNotMatch(report, /\*\*LIVE_OBSERVED_READY\*\*/, label);
        if (i === 1) {
          assert.equal(diagnostics.overall, null, label);
          assert.match(report, /Withheld: required forecast or actual revenue is missing or invalid/, label);
          assert.match(report, /No live management action/, label);
          assert.doesNotMatch(report, /Overall eligible|recalibrate volume|retain the model/, label);
        }
      } else {
        assert.equal(diagnostics.status, 'LIVE_OBSERVED_READY', label);
        if (i === 1) assert.equal(diagnostics.overall.wape, wape, label);
      }
    }
    console.log(`PASS ${label}`);
  }
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
