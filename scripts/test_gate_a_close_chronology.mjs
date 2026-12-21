#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = name => fileURLToPath(new URL(`./${name}.mjs`, import.meta.url));
const intake = process.argv[2] ?? script('validate_gate_a_intake_contract');
const reporter = process.argv[3] ?? script('build_live_forecast_accuracy_report');
const fields = fs.readFileSync(new URL('../data/forecast_snapshot_gate_a_intake_template.csv', import.meta.url), 'utf8').trim().split(',');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-gate-a-chronology-'));
// Intentionally exercise --mode=live with synthetic local data and reserved URLs. No actual approval.
const fixture = {
  snapshot_id: 'SCRATCH_ONLY', forecast_version_id: 'TEST_FROZEN', source_model_version: 'test-v1',
  forecast_created_at: '2025-01-10T09:00:00+07:00', forecast_cutoff_at: '2025-01-14T17:00:00+07:00',
  actual_period_close_date: '2025-02-28', actual_available_at: '2025-03-05T10:00:00+07:00',
  snapshot_status: 'FROZEN', evidence_class: 'LIVE_INTERNAL', company_id: 'TEST', brand_id: 'TEST',
  target_period: '2025-02', channel_id: 'TEST', forecast_revenue_vnd: 110_000_000, actual_revenue_vnd: 100_000_000,
  approver_name: 'Synthetic fixture only', approver_role: 'None', approval_reference: 'NO_ACTUAL_APPROVAL',
  source_system: 'Test only', source_export_uri: 'https://example.invalid/forecast',
  actuals_source_uri: 'https://example.invalid/actual', gate_a_eligible: 'YES', exclusion_reason: '',
  mapping_note: 'Synthetic live-path regression only', sha256: '0'.repeat(64),
};
const invalidDate = /valid close date and creation.*explicit known UTC offset/;
const closesLate = /actual availability must be on a calendar date after the declared close date/;
const cutoffOrder = /require creation at or before cutoff.*before close-day end and actual availability/;
const cases = [
  ['after cutoff but before close day', { actual_available_at: '2025-02-10T10:00:00+07:00' }, closesLate],
  ['same close day despite next UTC day', { actual_available_at: '2025-02-28T23:59:59-07:00' }, closesLate],
  ['first instant after local close day, previous UTC day', { actual_available_at: '2025-03-01T00:00:00+07:00' }, null],
  ['later closed actual', {}, null],
  ['real numeric zero stays valid', { forecast_revenue_vnd: 0, actual_revenue_vnd: 0 }, null],
  ['actual equals cutoff', { actual_available_at: '2025-01-14T10:00:00Z' }, cutoffOrder],
  ['creation after cutoff', { forecast_created_at: '2025-01-14T10:00:01Z' }, cutoffOrder],
  ['forecast frozen after local close day', { forecast_cutoff_at: '2025-02-28T17:00:00Z' }, cutoffOrder],
  ['date-only actual timestamp', { actual_available_at: '2025-03-05' }, invalidDate],
  ['zone-less cutoff', { forecast_cutoff_at: '2025-01-14T17:00:00' }, invalidDate],
  ['unknown actual offset', { actual_available_at: '2025-03-05T10:00:00-00:00' }, invalidDate],
  ['impossible calendar close', { actual_period_close_date: '2025-02-29' }, invalidDate],
  ['no partial accuracy release with one bad row', { actual_available_at: '2025-02-10T10:00:00+07:00' }, closesLate, true],
];
try {
  for (const [label, values, expectedIssue, mixed] of cases) {
    const input = path.join(directory, 'input.csv');
    const output = path.join(directory, 'output.md');
    const rows = [{ ...fixture, ...values }, ...(mixed ? [{ ...fixture, channel_id: 'OTHER' }] : [])];
    const body = rows.map(row => {
      assert(fields.every(field => Object.hasOwn(row, field)));
      return fields.map(field => row[field]).join(',');
    }).join('\n');
    fs.writeFileSync(input, `${fields.join(',')}\n${body}\n`);
    for (const [name, entry] of [['intake', intake], ['report', reporter]]) {
      const result = spawnSync(process.execPath, [entry, input, output, '--mode=live'], { encoding: 'utf8' });
      assert.equal(result.status, expectedIssue ? 1 : 0, `${label}/${name}: ${result.stderr || result.error?.message}`);
      const diagnostics = JSON.parse(result.stderr);
      const report = fs.readFileSync(output, 'utf8');
      if (expectedIssue) {
        assert.equal(diagnostics.status, 'FAIL', label);
        assert.match(report, expectedIssue, label);
        assert.doesNotMatch(report, /\*\*LIVE_OBSERVED_READY\*\*/, label);
        if (name === 'report') {
          assert.equal(diagnostics.overall, null, label);
          assert.match(report, /LIVE_INTERNAL \(submitted; not validated\)/, label);
          assert.match(report, /Withheld: forecast and actual dates/, label);
          assert.match(report, /No live management action/, label);
          assert.doesNotMatch(report, /Overall eligible|recalibrate volume|retain the model/, label);
        }
      } else {
        assert.equal(diagnostics.status, 'LIVE_OBSERVED_READY', label);
        if (name === 'report') assert.equal(diagnostics.overall.wape, values.actual_revenue_vnd === 0 ? null : 0.1, label);
      }
    }
    console.log(`PASS ${label}`);
  }
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
