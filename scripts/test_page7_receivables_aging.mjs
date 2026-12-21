import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('./validate_working_capital_semantics.mjs', import.meta.url));
const root = path.resolve(path.dirname(validator), '..');
const owner = 'site/data/generated/page7-cash-wc.json';
const source = 'data/finance_model/final_v1/fact_ar_snapshot.csv';
const originals = new Map([
  owner, source, 'data/governance/finance_metric_registry.csv',
  ...['dim_customer', 'dim_product', 'fact_inventory_snapshot', 'fact_ap_snapshot'].map(
    name => `data/finance_model/final_v1/${name}.csv`,
  ),
].map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]));

function changePacket(update) {
  const packet = JSON.parse(originals.get(owner));
  update(packet);
  return [owner, JSON.stringify(packet)];
}
function changeSource(update, month = '2025-12-01') {
  const [header, ...lines] = originals.get(source).trimEnd().split(/\r?\n/);
  const fields = header.split(',');
  const rows = new Map(lines.map((line, i) => [i, line.split(',')]).filter(([, columns]) => columns[0] === month));
  const cohort = Object.fromEntries([...rows.values()].map(columns => [
    columns[fields.indexOf('CustomerKey')], Object.fromEntries(fields.map((field, i) => [field, columns[i]])),
  ]));
  update(cohort);
  for (const [i, columns] of rows) {
    const updated = cohort[columns[fields.indexOf('CustomerKey')]];
    lines[i] = fields.map(field => updated[field]).join(',');
  }
  return [source, [header, ...lines, ''].join('\n')];
}

function replay(overrides, status, diagnostic) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'vn-page7-ar-age-'));
  try {
    for (const [file, content] of new Map([...originals, ...overrides])) {
      const destination = path.join(scratch, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, content);
    }
    const result = spawnSync(process.execPath, [validator], { cwd: scratch, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, diagnostic);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

const passed = /closing reconciliation to simulated AR, modeled AR 61\+, inventory and AP/;
test('exact December customer snapshot and numeric publication', () => replay([], 0, passed));
test('a genuine numeric zero closing customer and aging buckets still reconcile', () => {
  const fields = ['ClosingARVND', 'Aging0_30VND', 'Aging31_60VND', 'Aging61PlusVND'];
  const toCents = text => {
    const [whole, fractional = ''] = text.split('.');
    return BigInt(whole) * 100n + BigInt(fractional.padEnd(2, '0'));
  };
  replay([changeSource(({ CUS01, CUS02 }) => {
    // Transfer already allocated stock between customer keys; CUS02 balances
    // are whole VND with exact shares, so the same rounding residuals survive.
    for (const field of fields) {
      const total = toCents(CUS01[field]) + toCents(CUS02[field]);
      CUS01[field] = '0';
      CUS02[field] = `${total / 100n}.${(total % 100n).toString().padStart(2, '0')}`;
    }
  })], 0, passed);
});
test('unsupported rounded amount reaches Page 10 from the Page 7 owner packet', () => {
  replay([changePacket(data => { data.ar61PlusBn = 3.158; })], 1, /ar61PlusBn must be 2\.158 VND bn/);
});
test('numeric-looking text is not a released VND bn amount', () => {
  replay([changePacket(data => { data.ar61PlusBn = '2.158'; })], 1, /ar61PlusBn must be 2\.158 VND bn/);
});
test('missing published 61+ amount is not numeric zero', () => {
  replay([changePacket(data => { delete data.ar61PlusBn; })], 1, /ar61PlusBn must be 2\.158 VND bn/);
});
test('offsetting VND 100m reallocations keep all portfolio buckets and both closing balances unchanged', () => {
  replay([changeSource(({ CUS01, CUS02 }) => {
    CUS01.Aging0_30VND = '463636773.33';
    CUS01.Aging61PlusVND = '304958826.67';
    CUS02.Aging0_30VND = '606904420';
    CUS02.Aging61PlusVND = '84328880';
  })], 1, /CUS01\/Aging0_30VND does not match the synthetic allocation/);
});
test('a missing bucket is not a genuine zero', () => {
  replay([changeSource(({ CUS01 }) => { CUS01.Aging61PlusVND = ''; })], 1,
    /CUS01\/Aging61PlusVND does not match the synthetic allocation/);
});
test('a whole-cent error is not half-cent publisher rounding', () => {
  replay([changeSource(({ CUS02 }) => { CUS02.Aging61PlusVND = '184328880.01'; })], 1,
    /CUS02\/Aging61PlusVND does not match the synthetic allocation/);
});
test('a negative modeled age amount does not pass as reclassified cash', () => {
  replay([changeSource(({ CUS01 }) => { CUS01.Aging61PlusVND = '-0.01'; })], 1,
    /CUS01\/Aging61PlusVND does not match the synthetic allocation/);
});
test('AP closing keeps its independent raw source guard', () => {
  replay([changePacket(data => { data.apBn = 6.206; })], 1, /apBn must be 6\.205 VND bn/);
});
