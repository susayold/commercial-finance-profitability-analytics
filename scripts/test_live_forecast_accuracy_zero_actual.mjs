#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const intake = fileURLToPath(new URL('./validate_gate_a_intake_contract.mjs', import.meta.url));
const report = process.argv[2] ?? fileURLToPath(new URL('./build_live_forecast_accuracy_report.mjs', import.meta.url));
const template = new URL('../data/forecast_snapshot_gate_a_intake_template.csv', import.meta.url);
const fields = fs.readFileSync(template, 'utf8').trim().split(',');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-zero-actual-'));

// The live mode is exercised only with generated test data. No source or approval is real.
const fixture = {
  snapshot_id: 'SCRATCH_ONLY', forecast_version_id: 'TEST_FROZEN', source_model_version: 'test-v1',
  forecast_created_at: '2025-03-01T08:00:00Z', forecast_cutoff_at: '2025-03-02T08:00:00Z',
  actual_period_close_date: '2025-03-31', actual_available_at: '2025-04-02T08:00:00Z',
  snapshot_status: 'FROZEN', evidence_class: 'LIVE_INTERNAL', company_id: 'TEST', brand_id: 'TEST',
  target_period: '2025-03', approver_name: 'Synthetic fixture only', approver_role: 'None',
  approval_reference: 'NO_ACTUAL_APPROVAL', source_system: 'Test only',
  source_export_uri: 'https://example.invalid/forecast', actuals_source_uri: 'https://example.invalid/actual',
  gate_a_eligible: 'YES', exclusion_reason: '', mapping_note: 'Synthetic live-path regression only',
  sha256: '0'.repeat(64),
};
function run(script, input, output) {
  const result = spawnSync(process.execPath, [script, input, output, '--mode=live'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return { diagnostics: JSON.parse(result.stderr), body: fs.readFileSync(output, 'utf8') };
}

try {
  for (const [label, values, bias, wape] of [
    ['zero actual with nonzero forecast', [[120_000_000, 0]], null, null],
    ['zero actual with zero forecast', [[0, 0]], null, null],
    ['mixed actuals with valid zero error', [[0, 0], [100, 100]], 0, 0],
    ['mixed actuals with nonzero error', [[20, 0], [100, 100]], 0.2, 0.2],
  ]) {
    const input = path.join(directory, 'input.csv');
    const lines = values.map(([f, a], i) => {
      const row = { ...fixture, channel_id: `TEST_${i}`, forecast_revenue_vnd: f, actual_revenue_vnd: a };
      assert(fields.every(field => Object.hasOwn(row, field)));
      return fields.map(field => row[field]).join(',');
    });
    fs.writeFileSync(input, [fields.join(','), ...lines, ''].join('\n'));
    assert.equal(run(intake, input, path.join(directory, 'intake.md')).diagnostics.status, 'LIVE_OBSERVED_READY');
    const { diagnostics, body } = run(report, input, path.join(directory, 'output.md'));
    assert.equal(diagnostics.status, 'LIVE_OBSERVED_READY');
    assert.equal(diagnostics.overall.rows, values.length);
    assert.equal(diagnostics.overall.bias, bias);
    assert.equal(diagnostics.overall.wape, wape);
    const action = body.split('## Management action\n\n')[1];
    if (bias === null) {
      assert.match(body, /\| Overall eligible \| \d+ \| n\/a \| n\/a \|/);
      assert.match(action, /unavailable because eligible actual revenue totals zero/);
      assert.doesNotMatch(action, /within the current control band/);
    } else {
      assert.match(action, bias === 0 ? /retain the model/ : /materially above actuals/);
    }
    console.log(`PASS ${label}`);
  }
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
