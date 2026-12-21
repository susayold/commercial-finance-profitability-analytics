#!/usr/bin/env node
import fs from 'node:fs';
const root = process.cwd();
const registry = fs.readFileSync(`${root}/data/governance/finance_metric_registry.csv`, 'utf8');
const packet = `${root}/site/data/generated/page7-cash-wc.json`;
const page7 = JSON.parse(fs.readFileSync(packet, 'utf8'));
if (!registry.includes('DIO_PROXY') || !registry.includes('DPO_PROXY') || !registry.includes('CCC,Cash Conversion Cycle')) process.exit(1);
if (page7.evidence_class !== 'PROXY_DERIVED' || page7.ccc !== page7.dso + page7.dioProxy - page7.dpo) process.exit(1);
function requireTrend(condition, message) {
  if (!condition) { console.error(`Page 7 modeled CCC: ${message}`); process.exit(1); }
}
const [mode, ...extra] = process.argv.slice(2);
requireTrend(!extra.length && (mode === undefined || mode === '--write-ccc-trend' || mode === '--write-dec-inventory'), 'unknown mode; use an explicit write mode only to rebuild its derived section');
function readCsv(file) {
  const [header, ...lines] = fs.readFileSync(`${root}/data/finance_model/final_v1/${file}`, 'utf8').trimEnd().split(/\r?\n/);
  const columns = header.split(',');
  return lines.map((line) => {
    const fields = line.split(',');
    requireTrend(fields.length === columns.length, `${file} has a malformed row`);
    return Object.fromEntries(columns.map((column, i) => [column, fields[i]]));
  });
}
function dimensionKeys(file, key, count) {
  const keys = readCsv(file).map(row => row[key]);
  requireTrend(keys.length === count && keys.every(Boolean) && new Set(keys).size === count, `${file} must have ${count} unique modeled entity keys`);
  return new Set(keys);
}
const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}-01`);
function repeatedAssumption(file, key, expectedKeys, field) {
  const byMonth = new Map(months.map(month => [month, new Map()]));
  for (const row of readCsv(file).filter(row => row.MonthStart?.startsWith('2025-'))) {
    const group = byMonth.get(row.MonthStart);
    requireTrend(group && expectedKeys.has(row[key]) && !group.has(row[key]), `${file} invalid month, unknown key or duplicate: ${row.MonthStart}/${row[key]}`);
    requireTrend(row.EvidenceClass === 'SIMULATED' && /^\d+$/.test(row[field] ?? '') && Number.isSafeInteger(Number(row[field])), `${file} invalid modeled ${field} at ${row.MonthStart}/${row[key]}`);
    group.set(row[key], Number(row[field]));
  }
  return months.map(month => {
    const group = byMonth.get(month);
    requireTrend(group.size === expectedKeys.size, `${file} ${month} missing modeled keys (${group.size}/${expectedKeys.size})`);
    const inputs = new Set(group.values());
    requireTrend(inputs.size === 1, `${file} ${month} inconsistent modeled ${field}`);
    return [...inputs][0];
  });
}
const dso = repeatedAssumption('fact_ar_snapshot.csv', 'CustomerKey', dimensionKeys('dim_customer.csv', 'CustomerKey', 10), 'DSODays');
const skuKeys = dimensionKeys('dim_product.csv', 'ProductKey', 12);
const dio = repeatedAssumption('fact_inventory_snapshot.csv', 'SKUKey', skuKeys, 'DIOProxyDays');
// The core synthetic generator defines four portfolio suppliers, SUP1–SUP4.
const dpo = repeatedAssumption('fact_ap_snapshot.csv', 'SupplierKey', new Set(['SUP1', 'SUP2', 'SUP3', 'SUP4']), 'DPODays');
const expectedTrend = months.map((month, i) => ({ month: month.slice(0, 7), dso: dso[i], dioProxy: dio[i], dpo: dpo[i], ccc: dso[i] + dio[i] - dpo[i] }));
const dec = expectedTrend.at(-1);
requireTrend(dec.dso === page7.dso && dec.dioProxy === page7.dioProxy && dec.dpo === page7.dpo && dec.ccc === page7.ccc, 'December modeled source does not reconcile to the existing Page 7 snapshot');
function requireInventory(condition, message) {
  if (!condition) { console.error(`Page 7 Dec-2025 modeled inventory: ${message}`); process.exit(1); }
}
const inventory = readCsv('fact_inventory_snapshot.csv').filter(row => row.MonthStart === '2025-12-01');
const inventoryKeys = new Set(inventory.map(row => row.SKUKey));
requireInventory(inventory.length === skuKeys.size && inventoryKeys.size === skuKeys.size && inventory.every(row => skuKeys.has(row.SKUKey)), 'missing, duplicate or unknown SKU in closing snapshot');
function unsignedCents(amount) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount ?? '')) return null;
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
function closingCents(row) {
  const value = unsignedCents(row.ClosingInventoryVND);
  requireInventory(row.EvidenceClass === 'SIMULATED' && value !== null && /^(true|false)$/.test(row.SlowMovingFlag ?? ''), `invalid closing value, modeled evidence or slow flag for ${row.SKUKey}`);
  requireInventory(value <= BigInt(Number.MAX_SAFE_INTEGER), `closing amount outside supported precision for ${row.SKUKey}`);
  return value;
}
const ranked = inventory.map(row => ({ sku: row.SKUKey, cents: closingCents(row), slowMoving: row.SlowMovingFlag === 'true' }))
  .sort((a, b) => a.cents === b.cents ? a.sku.localeCompare(b.sku, 'en') : a.cents < b.cents ? 1 : -1);
const flagged = ranked.filter(row => row.slowMoving);
const total = ranked.reduce((sum, row) => sum + row.cents, 0n);
const slow = flagged.reduce((sum, row) => sum + row.cents, 0n);
requireInventory(total > 0n && total <= BigInt(Number.MAX_SAFE_INTEGER) && Number((Number(total) / 1e11).toFixed(3)) === page7.inventoryBn && Number((Number(slow) / 1e11).toFixed(3)) === page7.slowInventoryBn, 'source total or flagged carrying value does not reconcile to the existing rounded Page 7 anchors');
const expectedInventory = {
  period: '2025-12', skuCount: ranked.length, totalVnd: Number(total) / 100, slowVnd: Number(slow) / 100,
  flaggedSkus: flagged.map(row => row.sku),
  topFive: ranked.slice(0, 5).map(({ sku, cents, slowMoving }) => ({ sku, closingVnd: Number(cents) / 100, slowMoving })),
};
if (mode) {
  const next = mode === '--write-ccc-trend' ? { ...page7, cccTrend: expectedTrend } : { ...page7, inventoryDec: expectedInventory };
  fs.writeFileSync(packet, JSON.stringify(next, null, 2) + '\n');
} else {
  requireTrend(JSON.stringify(page7.cccTrend) === JSON.stringify(expectedTrend), 'published trend does not reconcile to the 12 modeled source months');
  requireInventory(JSON.stringify(page7.inventoryDec) === JSON.stringify(expectedInventory), 'published top-five or slow flags are stale versus the modeled closing snapshot');

  // DSO/DPO controls above already validate the exact customer/supplier months and keys.
  function closingTotal(file, key, field) {
    return readCsv(file).filter(row => row.MonthStart === '2025-12-01').reduce((sum, row) => {
      const amount = unsignedCents(row[field]);
      if (amount === null) throw new Error(`Page 7 Dec-2025 working capital: invalid modeled ${field} for ${row[key]}`);
      return sum + amount;
    }, 0n);
  }
  // Sum raw cents before rounding once to the Page 7's public 0.001bn (VND 1m) precision.
  const roundBn = cents => {
    const magnitude = cents < 0n ? -cents : cents;
    return (cents < 0n ? -1 : 1) * Number((magnitude + 50_000_000n) / 100_000_000n) / 1000;
  };
  // The December Page 7 AR aging and the Page 10 drill-in use the same
  // synthetic owner snapshot. Allocations come from build_powerbi_final_v1.py,
  // not invoice due dates: 55%, 25%, 20%, each rounded to cents by the builder.
  let ar = 0n, ar61Plus = 0n;
  const arShares = [['Aging0_30VND', 55n], ['Aging31_60VND', 25n], ['Aging61PlusVND', 20n]];
  for (const row of readCsv('fact_ar_snapshot.csv').filter(row => row.MonthStart === '2025-12-01')) {
    const closing = unsignedCents(row.ClosingARVND);
    if (closing === null) throw new Error(`Page 7 Dec-2025 modeled AR aging: invalid ClosingARVND for ${row.CustomerKey}`);
    ar += closing;
    for (const [field, share] of arShares) {
      const amount = unsignedCents(row[field]);
      // Compare cents × 100 as integers, allowing exactly half a cent of
      // independent rounding (either direction) per source bucket.
      if (amount === null || amount * 100n - closing * share > 50n || closing * share - amount * 100n > 50n) {
        throw new Error(`Page 7 Dec-2025 modeled AR aging: ${row.CustomerKey}/${field} does not match the synthetic allocation`);
      }
      if (field === 'Aging61PlusVND') ar61Plus += amount;
    }
  }
  const ap = closingTotal('fact_ap_snapshot.csv', 'SupplierKey', 'ClosingAPVND');
  for (const [field, raw] of [['arBn', ar], ['ar61PlusBn', ar61Plus], ['apBn', ap], ['operatingWcBn', ar + total - ap]]) {
    if (page7[field] !== roundBn(raw)) {
      console.error(`Page 7 Dec-2025 working capital: ${field} must be ${roundBn(raw)} VND bn from the simulated closing source`);
      process.exit(1);
    }
  }
  console.log('PASS: Page 7 Dec closing reconciliation to simulated AR, modeled AR 61+, inventory and AP');
}
console.log('PASS: working-capital proxy semantics and CCC formula; 12 modeled source months and Dec inventory reconciliation');
