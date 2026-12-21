#!/usr/bin/env node
// Run from any directory. Optional argument: a baseline builder to check against the same fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builder = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'scripts/build_page5_costing_data.mjs');
const files = {
  summary: 'data/costing/standard_cost_reconciliation.csv',
  detail: 'data/costing/cost_variance_monthly.csv',
  inventory: 'data/costing/inventory_reserve_monthly.csv',
  master: 'data/costing/standard_cost_master.csv',
};
const output = 'site/data/generated/page5-costing.json';
const sources = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, fs.readFileSync(path.join(root, file), 'utf8')]));
const baseline = fs.readFileSync(path.join(root, output));
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-page5-costing-'));
const write = (file, contents) => {
  const target = path.join(scratch, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, contents);
};
const rewrite = (input, prefix, convert) => {
  let hits = 0;
  const output = input.split('\n').map((line) => {
    if (!line.startsWith(prefix)) return line;
    hits++;
    return convert(line.replace(/\r$/, '')) + (line.endsWith('\r') ? '\r' : '');
  }).join('\n');
  assert.equal(hits, 1, 'fixture selector must be unique: ' + prefix);
  return output;
};
const reverseRows = (input) => {
  const [header, ...rows] = input.trimEnd().split(/\r?\n/);
  return [header, ...rows.reverse()].join('\n') + '\n';
};
const run = (changes = {}, preserve = false) => {
  for (const [key, file] of Object.entries(files)) write(file, changes[key] ?? sources[key]);
  if (preserve) write(output, baseline); else fs.rmSync(path.join(scratch, output), { force: true });
  return spawnSync(process.execPath, [builder], { cwd: scratch, encoding: 'utf8' });
};
const accept = (label, result) => {
  assert.equal(result.status, 0, label + ': ' + result.stderr);
  assert.deepEqual(fs.readFileSync(path.join(scratch, output)), baseline, label + ': generated data must remain byte-identical');
  console.log('PASS ' + label);
};
const reject = (label, result, pattern, preserve = false) => {
  assert.notEqual(result.status, 0, label + ': malformed source published a costing snapshot');
  assert.match(result.stderr, pattern, label);
  if (preserve) assert.deepEqual(fs.readFileSync(path.join(scratch, output)), baseline);
  else assert.ok(!fs.existsSync(path.join(scratch, output)), label + ': no generated snapshot');
  console.log('PASS rejects ' + label);
};

try {
  const zeroCostVariance = sources.detail.split(/\r?\n/).find(line => line.startsWith('2025-12,SKU036,')).split(',');
  assert.equal(zeroCostVariance[11], '0', 'known master SKU can legitimately have zero cost variance');
  accept('authentic approved FY2025 source, including zero variance', run());
  const wrongKey = rewrite(sources.detail, '2025-12,SKU009,', line => line.replace('SKU009', 'SKU037'));
  reject('same-count December rows with unknown SKU037 replacing approved SKU009', run({ detail: wrongKey }, true),
    /SKU membership failed for 2025-12: unknown SKU037; missing approved SKU009/, true);
  const duplicateMaster = rewrite(sources.master, 'SKU036,', line => line.replace(/^SKU036/, 'SKU009'));
  reject('approved master duplicate SKU009 and missing SKU036', run({ master: duplicateMaster }),
    /costing master requires 36 distinct approved SKUs/);

  const moved = rewrite(sources.summary, '2025-12,', (l) => {
    const cells = l.split(',');
    cells[2] = (Number(cells[2]) - 100000000).toFixed(2);
    cells[3] = (Number(cells[3]) + 100000000).toFixed(2);
    return cells.join(',');
  });
  reject('same-total Dec material-to-usage reclassification', run({ summary: moved }, true),
    /cost-detail tie failed for 2025-12 \/ material_price_variance_vnd/, true);
  const replaceCell = (line, column, value) => {
    const fields = line.split(',');
    fields[column] = String(value(Number(fields[column])));
    return fields.join(',');
  };
  const badSkuTotal = rewrite(sources.detail, '2025-12,SKU036,', line => replaceCell(line, 11, total => total + 100000000));
  reject('invented December SKU036 variance with unchanged COGS and monthly totals', run({ detail: badSkuTotal }, true),
    /SKU variance tie failed for 2025-12 \/ SKU036/, true);
  const balancedMoney = rewrite(
    rewrite(sources.detail, '2025-12,SKU035,', line => replaceCell(line, 8, amount => amount + 1000000)),
    '2025-12,SKU036,', line => replaceCell(line, 8, amount => amount - 1000000));
  reject('offsetting SKU driver discrepancies that net to the same monthly driver', run({ detail: balancedMoney }),
    /SKU driver tie failed for 2025-12 \/ SKU035/);
  accept('same FY2025 months in reverse physical order', run({ summary: reverseRows(sources.summary) }));
  const duplicateMonth = rewrite(sources.summary, '2025-11,', (line) => line.replace(/^2025-11/, '2025-12'));
  reject('duplicate Dec / missing Nov with 12 monthly rows', run({ summary: duplicateMonth }),
    /exactly one reconciliation row per FY2025 month/);
  const duplicateSku = rewrite(sources.detail, '2025-12,SKU036,', (line) => line.replace('SKU036', 'SKU009'));
  reject('duplicate SKU009 / missing SKU036 with 36 Dec detail rows', run({ detail: duplicateSku }),
    /36 distinct cost-detail SKUs for 2025-12/);
  const blank = rewrite(sources.summary, '2025-12,', (line) => {
    const cells = line.split(',');
    cells[3] = '';
    return cells.join(',');
  });
  reject('blank signed driver is not zero', run({ summary: blank }), /invalid usage_yield_variance_vnd for 2025-12/);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
