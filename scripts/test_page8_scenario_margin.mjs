import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Run: node --test scripts/test_page8_scenario_margin.mjs
const root = fileURLToPath(new URL('..', import.meta.url));
const builder = fileURLToPath(new URL('./build_page8_forecast_data.mjs', import.meta.url));
const validator = fileURLToPath(new URL('./validate_page8_forecast.mjs', import.meta.url));
const owner = 'data/governance/recruiter_metric_snapshot.json';
const packet = 'site/data/generated/page8-forecast.json';
const files = [owner, packet, 'data/forecast/rolling_origin_revenue_backtest_summary.json',
  'data/planning/three_year_operating_plan.csv', 'site/app/forecast-page8.tsx'];
const originals = new Map(files.map(file => [file, fs.readFileSync(path.join(root, file))]));

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-page8-margin-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  for (const [file, bytes] of originals) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
  return {
    read: file => JSON.parse(fs.readFileSync(path.join(temp, file), 'utf8')),
    edit(file, edit) {
      const json = this.read(file);
      edit(json);
      fs.writeFileSync(path.join(temp, file), JSON.stringify(json));
    },
    run(script, code, error) {
      const out = spawnSync(process.execPath, [script], { cwd: temp, encoding: 'utf8' });
      assert.ifError(out.error);
      assert.equal(out.signal, null);
      assert.equal(out.status, code, out.stdout + out.stderr);
      if (error) assert.match(out.stderr, error);
    },
    assertPacketUnchanged() {
      assert.deepEqual(fs.readFileSync(path.join(temp, packet)), originals.get(packet));
    },
  };
}
const downside = data => data.scenarioRange.find(row => row.name === 'Downside');

test('approved source: Upside 20.357% and all existing scenario and Base records are unchanged', (t) => {
  const f = fixture(t);
  const before = f.read(packet);
  f.run(builder, 0);
  const after = f.read(packet);
  assert.deepEqual(after.scenarioRange, before.scenarioRange);
  assert.deepEqual(after.currentLanding, before.currentLanding);
  assert.equal(after.scenarioRange.find(row => row.name === 'Upside').margin, 20.357);
  f.run(validator, 0);
});

for (const [description, edit, error] of [
  ['the 10pp Downside source drift', o => { o.scenarios.DOWNSIDE.EBITDA_PROXY_MARGIN.value = 14.5423; }, /Downside: 14\.5423% does not match/],
  ['numeric-looking text in the owner rate', o => { o.scenarios.DOWNSIDE.EBITDA_PROXY_MARGIN.value = '4.5423'; }, /Downside\/EBITDA_PROXY_MARGIN must be a finite number in %/],
  ['percentage points used as the ratio unit', o => { o.scenarios.DOWNSIDE.EBITDA_PROXY_MARGIN.unit = 'pp'; }, /Downside\/EBITDA_PROXY_MARGIN must be a finite number in %/],
  ['zero owner revenue', o => { o.scenarios.DOWNSIDE.REV_NET.value = 0; }, /Downside\/REV_NET must have a positive/],
  ['negative owner revenue', o => { o.scenarios.DOWNSIDE.REV_NET.value = -76.9061; }, /Downside\/REV_NET must have a positive/],
  ['just outside the rounding interval', o => { o.scenarios.UPSIDE.EBITDA_PROXY_MARGIN.value = 20.3571; }, /Upside: 20\.3571% does not match/],
  ['wrong source period', o => { o.current_period = 'FY2026'; }, /expected FY2025 Base, Upside and Downside/],
]) test(`build and standalone QA withhold ${description}`, (t) => {
  const f = fixture(t);
  f.edit(owner, edit);
  f.run(builder, 1, error);
  f.assertPacketUnchanged();
  f.run(validator, 1, error);
});

test('a coherent owner change within the legacy pins is accepted after rebuilding', (t) => {
  const f = fixture(t);
  f.edit(owner, o => {
    o.scenarios.DOWNSIDE.EBITDA_PROXY.value = 3.4934;
    o.scenarios.DOWNSIDE.EBITDA_PROXY_MARGIN.value = 4.5424;
  });
  f.run(builder, 0);
  f.run(validator, 0);
  assert.equal(downside(f.read(packet)).margin, 4.5424);
});

for (const [description, edit, error] of [
  ['a duplicate and omitted scenario without changing row count', d => { d.scenarioRange[1] = d.scenarioRange[0]; }, /exactly one published Base scenario|exactly one published Downside scenario/],
  ['a different published current Base margin', d => { d.currentLanding.margin = 15.629; }, /current Base landing\/margin does not match/],
  ['a numeric-looking published margin', d => { downside(d).margin = '4.5423'; }, /Downside\/margin does not match/],
  ['a coherent published Downside pair not backed by the owner', d => { downside(d).ebitda = 3.4934; downside(d).margin = 4.5424; }, /Downside\/ebitda does not match/],
]) test(`standalone QA rejects ${description}`, (t) => {
  const f = fixture(t);
  f.run(builder, 0);
  f.edit(packet, edit);
  f.run(validator, 1, error);
});

for (const margin of [0, -0.0001, 0.0001]) test(`producer accepts coherent signed ${margin}% close to rounded-zero EBITDA`, (t) => {
  const f = fixture(t);
  f.edit(owner, o => {
    o.scenarios.DOWNSIDE.EBITDA_PROXY.value = 0;
    o.scenarios.DOWNSIDE.EBITDA_PROXY_MARGIN.value = margin;
  });
  // The existing full validator has separate absolute FY2025 scenario pins.
  f.run(builder, 0);
  assert.equal(downside(f.read(packet)).margin, margin);
});

const historicalPrimary = (payload, month = 1) => payload.historicalBacktest.results.find(r => r.horizonMonths === month);
const horizonSource = 'data/forecast/rolling_origin_revenue_backtest_summary.json';

test('Page 8 transmits exact MAE in whole VND units (with cents) and the matched primary model', (t) => {
  const f = fixture(t);
  f.run(builder, 0);
  f.run(validator, 0);
  const raw = f.read(horizonSource);
  const data = f.read(packet);
  for (const horizon of [1, 3, 6]) {
    const source = raw.results.find(r => r.horizon_months === horizon && r.model_id === raw.primary_model);
    const published = historicalPrimary(data, horizon);
    assert.deepEqual([published.modelId,published.maeVnd],[source.model_id,source.mae_vnd]);
  }
});

for (const [description, edit] of [
  ['MAE scaled to another unit before display', d => { historicalPrimary(d).maeVnd /= 1000; }],
  ['a correct MAE attached to the wrong horizon', d => { historicalPrimary(d).maeVnd = historicalPrimary(d, 6).maeVnd; }],
  ['a challenger label on an unchanged primary result', d => { historicalPrimary(d).modelId = 'LINEAR_TREND_12'; }],
  ['a numeric-looking MAE instead of a numeric amount', d => { const row = historicalPrimary(d); row.maeVnd = String(row.maeVnd); }],
]) test(`Page 8 historical handoff rejects ${description}`, (t) => {
  const f = fixture(t);
  f.run(builder, 0);
  f.edit(packet, edit);
  f.run(validator, 1, /1M Page 8 primary model and MAE \(VND\) must match the validated horizon source/);
});

test('Page 8 historical handoff requires a unique matched source horizon', (t) => {
  const f = fixture(t);
  f.run(builder, 0);
  f.edit(horizonSource, raw => {
    const match = raw.results.find(r => r.horizon_months === 3 && r.model_id === raw.primary_model);
    raw.results.push({ ...match });
  });
  f.run(validator, 1, /3M Page 8 primary model and MAE \(VND\) must match the validated horizon source/);
});
