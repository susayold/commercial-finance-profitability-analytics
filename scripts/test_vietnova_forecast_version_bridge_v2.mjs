import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('./validate_forecast_versioning_backtest_v2.mjs', import.meta.url));
const root = path.resolve(path.dirname(validator), '..');
const folder = 'data/forecast';
const files = [
  'forecast_versioned_snapshots_v2.csv', 'forecast_backtest_metrics_v2.csv',
  'forecast_version_bridge_v2.csv', 'forecast_override_log_v2.csv', 'forecast_versioning_backtest_v2_summary.json',
];
const [snapshots, , bridge] = files;
const originals = new Map(files.map(file => [file, fs.readFileSync(path.join(root, folder, file), 'utf8')]));

function edit(file, mutate) {
  // The scoped snapshot and bridge artifacts use unquoted fields.
  const [header, ...body] = originals.get(file).trimEnd().split(/\r?\n/);
  const fields = header.split(',');
  const rows = body.map(line => {
    const values = line.split(',');
    assert.equal(values.length, fields.length);
    return Object.fromEntries(fields.map((field, i) => [field, values[i]]));
  });
  mutate(rows);
  return [file, [header, ...rows.map(row => fields.map(field => row[field]).join(',')), ''].join('\n')];
}
function target(rows, period, snapshot) {
  const row = rows.find(r => r.target_period === period && r.metric_id === 'CFO' &&
    (snapshot ? r.forecast_version === 'RF1' : r.from_version === 'BUDGET' && r.to_version === 'RF1'));
  assert.ok(row, period);
  return row;
}

function replay(overrides, exit, message) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-forecast-bridge-'));
  try {
    const destination = path.join(temp, folder);
    fs.mkdirSync(destination, { recursive: true });
    for (const [file, content] of new Map([...originals, ...overrides])) {
      fs.writeFileSync(path.join(destination, file), content);
    }
    const result = spawnSync(process.execPath, [validator], { cwd: temp, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, exit, result.stdout + result.stderr);
    for (const regex of [].concat(message)) assert.match(result.stdout, regex);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

test('all 240 canonical synthetic bridge rows pass both controls', () => {
  replay([], 0, [/PASS bridge_frozen_endpoints .*240\/240/, /PASS bridge_illustrative_allocations/]);
});
test('CFO VND10m shifted from volume to WC still sums but cannot pass either named leg', () => {
  replay([edit(bridge, rows => {
    const row = target(rows, '2025-12');
    assert.deepEqual([row.volume_effect_vnd, row.wc_effect_vnd, row.total_change_vnd], ['-22070221.26', '-1655266.59', '-55175553.15']);
    row.volume_effect_vnd = '-12070221.26';
    row.wc_effect_vnd = '-11655266.59';
  })], 1, [/PASS bridge_frozen_endpoints/, /FAIL bridge_illustrative_allocations .*2025-12\/CFO\/BUDGET\/RF1\/volume_effect_vnd.*wc_effect_vnd/]);
});
test('an internally correct November CFO bridge cannot be reported as December', () => {
  replay([edit(bridge, rows => {
    Object.assign(target(rows, '2025-12'), target(rows, '2025-11'), { target_period: '2025-12' });
  })], 1, [/FAIL bridge_frozen_endpoints .*2025-12\/CFO\/BUDGET\/RF1/, /PASS bridge_illustrative_allocations/]);
});
test('repeating November does not fill the missing December transition', () => {
  replay([edit(bridge, rows => {
    Object.assign(target(rows, '2025-12'), target(rows, '2025-11'));
  })], 1, /FAIL bridge_frozen_endpoints .*239\/240.*2025-11\/CFO\/BUDGET\/RF1/);
});
test('a second frozen snapshot with the same version/metric/month does not win silently', () => {
  replay([edit(snapshots, rows => {
    Object.assign(target(rows, '2025-12', true), target(rows, '2025-11', true));
  })], 1, /FAIL bridge_frozen_endpoints .*2025-11\/CFO\/BUDGET\/RF1/);
});
test('an unfrozen endpoint is not eligible even when its forecast amount agrees', () => {
  replay([edit(snapshots, rows => { target(rows, '2025-12', true).snapshot_status = 'DRAFT'; })],
    1, /FAIL bridge_frozen_endpoints .*2025-12\/CFO\/BUDGET\/RF1/);
});
test('blank allocation is never a zero amount', () => {
  replay([edit(bridge, rows => { target(rows, '2025-12').wc_effect_vnd = ''; })],
    1, /FAIL bridge_illustrative_allocations .*2025-12\/CFO\/BUDGET\/RF1\/wc_effect_vnd/);
});
test('a forecast leg retains the published sign', () => {
  replay([edit(bridge, rows => { target(rows, '2025-12').volume_effect_vnd = '22070221.26'; })],
    1, /FAIL bridge_illustrative_allocations .*2025-12\/CFO\/BUDGET\/RF1\/volume_effect_vnd/);
});
test('either stored cent at the negative half-cent boundary is accepted', () => {
  replay([edit(bridge, rows => {
    const row = target(rows, '2025-02');
    assert.deepEqual([row.total_change_vnd, row.price_effect_vnd], ['-28746178.94', '-7186544.74']);
    // 25% × -28,746,178.94 = -7,186,544.735 exactly.
    row.price_effect_vnd = '-7186544.73';
  })], 0, /PASS bridge_illustrative_allocations/);
});
test('1.5 cents away is not the half-cent boundary', () => {
  replay([edit(bridge, rows => { target(rows, '2025-02').price_effect_vnd = '-7186544.75'; })],
    1, /FAIL bridge_illustrative_allocations .*2025-02\/CFO\/BUDGET\/RF1\/price_effect_vnd/);
});
