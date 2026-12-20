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
requireTrend(!extra.length && (mode === undefined || mode === '--write-ccc-trend'), 'unknown mode; use --write-ccc-trend only to rebuild the derived trend');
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
const dio = repeatedAssumption('fact_inventory_snapshot.csv', 'SKUKey', dimensionKeys('dim_product.csv', 'ProductKey', 12), 'DIOProxyDays');
// The core synthetic generator defines four portfolio suppliers, SUP1–SUP4.
const dpo = repeatedAssumption('fact_ap_snapshot.csv', 'SupplierKey', new Set(['SUP1', 'SUP2', 'SUP3', 'SUP4']), 'DPODays');
const expectedTrend = months.map((month, i) => ({ month: month.slice(0, 7), dso: dso[i], dioProxy: dio[i], dpo: dpo[i], ccc: dso[i] + dio[i] - dpo[i] }));
const dec = expectedTrend.at(-1);
requireTrend(dec.dso === page7.dso && dec.dioProxy === page7.dioProxy && dec.dpo === page7.dpo && dec.ccc === page7.ccc, 'December modeled source does not reconcile to the existing Page 7 snapshot');
if (mode === '--write-ccc-trend') fs.writeFileSync(packet, JSON.stringify({ ...page7, cccTrend: expectedTrend }, null, 2) + '\n');
else requireTrend(JSON.stringify(page7.cccTrend) === JSON.stringify(expectedTrend), 'published trend does not reconcile to the 12 modeled source months');
console.log('PASS: working-capital proxy semantics and CCC formula; 12 modeled source months');
