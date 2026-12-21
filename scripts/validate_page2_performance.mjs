import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataPath = path.join(root, 'site', 'data', 'generated', 'page2-performance.json');
const componentPath = path.join(root, 'site', 'app', 'performance-page2.tsx');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const component = fs.readFileSync(componentPath, 'utf8');
const failures = [];
const approx = (a, b, tolerance = 0.0002) => Math.abs(a - b) <= tolerance;
const check = (condition, message) => { if (!condition) failures.push(message); };

const evidenceOnly = process.argv.includes('--check-evidence-only');
if (!evidenceOnly) {
  check(approx(data.canonical.revenue, 82.5138), 'canonical revenue');
  check(approx(data.canonical.grossProfit, 26.9150), 'canonical gross profit');
  check(approx(data.canonical.cogs, data.canonical.revenue - data.canonical.grossProfit), 'COGS derivation');
  check(approx(data.canonical.ebitdaProxy, data.canonical.grossProfit - data.canonical.opex, 0.0002), 'gross profit - OPEX = EBITDA proxy');
  check(data.monthly.length === 12, '12 FY2025 monthly rows');
  const pvmTotals = Object.fromEntries(data.pvm.flatMap((row) => row.components).reduce((map, component) => map.set(component.component, (map.get(component.component) ?? 0) + component.amount), new Map()));
  check(['PRICE', 'VOLUME', 'MIX_RESIDUAL', 'NEW_DISCONTINUED', 'GTN_LEAKAGE'].every((key) => pvmTotals[key] !== undefined), 'PVM component coverage');
  const pvmDelta = data.pvm.reduce((sum, row) => sum + row.delta, 0) - Object.values(pvmTotals).reduce((sum, value) => sum + value, 0);
  check(Math.abs(pvmDelta) < 0.001, 'PVM bridge reconciliation');
  check(component.includes('Actual (Simulated)'), 'controlled Actual wording');
  check(component.includes('EBITDA Proxy is a management measure, not statutory EBITDA.'), 'proxy disclaimer');
  check(!/Power\s*BI/i.test(component), 'no active Power BI reference');
  check(component.includes('Contribution is shown as a parallel commercial lens') || component.includes('parallel commercial lens'), 'parallel contribution lens');
}

// External forecast evidence and the synthetic OPEX bridge are independent.
const governed = JSON.parse(fs.readFileSync(path.join(root, 'data/governance/project_status_nonbi.json'), 'utf8'));
const externalOpen = governed.external_status === 'PENDING_EXTERNAL_INPUT' &&
  governed.forecast_historical_backtest?.live_accuracy_claim_allowed === false;
check(externalOpen, 'forecast evidence owner: live accuracy must remain input-gated');
const forecastNotice = component.match(/<p\b[^<>]*>([^<]*)<\/p>\s*<\/main>/)?.[1] ?? '';
check(forecastNotice.includes('Live forecast accuracy has not been validated.'),
  'Page 2 must disclose the live forecast accuracy boundary in its closing paragraph');
check(data.period === 'FY2025' && data.currency === 'VND bn', 'OPEX bridge requires the FY2025 VND bn packet');

function csv(relative, expected) {
  const [headers, ...rows] = fs.readFileSync(path.join(root, relative), 'utf8')
    .trimEnd().split(/\r?\n/).map(line => line.split(','));
  if (expected.some(k => headers.filter(h => h === k).length !== 1)) {
    check(false, `${relative}: required columns missing or duplicated`);
    return [];
  }
  return rows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
}
const ownerRows = csv('data/scenarios/scenario_summary.csv', ['period', 'scenario', 'opex_vnd_bn', 'evidence_class'])
  .filter(row => row.period === 'FY2025' && row.scenario === 'BASE');
const ownerOpex = ownerRows[0]?.opex_vnd_bn;
const hasOwner = ownerRows.length === 1 && ownerRows[0].evidence_class === 'PROXY_DERIVED' &&
  /^-?\d+(?:\.\d+)?$/.test(ownerOpex ?? '') && Number.isFinite(Number(ownerOpex));
check(hasOwner, 'OPEX canonical owner: one numeric FY2025/BASE proxy-derived OPEX in VND bn is required');
const canonical = hasOwner ? Number(ownerOpex) : null;
const control = data.opexControls;
check(hasOwner && control?.canonicalTotal === canonical && data.canonical?.opex === canonical,
  `OPEX canonical basis must match FY2025/BASE scenario owner (${canonical} VND bn)`);

const categories = new Map([['Salary', 'PayrollVND'], ['Bonus', 'BonusVND'],
  ['Benefits', 'BenefitsVND'], ['Non-People OPEX', 'NonPayrollOPEXVND']]);
const moneyFields = ['OPEXActualVND', ...categories.values()];
const roster = csv('data/finance_model/final_v1/fact_opex_headcount.csv',
  ['Period', 'CompanyKey', 'CostCenterKey', 'EvidenceClass', 'SourceSystem', ...moneyFields]);
const centers = ['CC-SALES', 'CC-MKT', 'CC-FIN', 'CC-OPS', 'CC-IT'];
const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
const expectedKeys = new Set(months.flatMap(month => centers.map(center => `${month}/${center}`)));
const sourceCents = new Map(moneyFields.map(field => [field, 0n]));
const costCenterCents = new Map(centers.map(center => [center, 0n]));
const monthCents = new Map(months.map(month => [month, 0n]));
const readCents = raw => {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw ?? '');
  return m ? BigInt(m[1] + m[2] + (m[3] ?? '').padEnd(2, '0')) : null;
};
for (const row of roster.filter(row => row.Period?.startsWith('2025-'))) {
  const key = `${row.Period}/${row.CostCenterKey}`;
  if (!expectedKeys.delete(key) || row.CompanyKey !== 'VN' || row.EvidenceClass !== 'SIMULATED' ||
      row.SourceSystem !== 'synthetic_planning') {
    check(false, `OPEX detail source: unexpected, duplicate or wrong-scope row ${key}`);
    continue;
  }
  for (const field of moneyFields) {
    const value = readCents(row[field]);
    if (value === null) check(false, `OPEX detail source: missing or invalid ${key}/${field}`);
    else {
      sourceCents.set(field, sourceCents.get(field) + value);
      if (field === 'OPEXActualVND') {
        costCenterCents.set(row.CostCenterKey, costCenterCents.get(row.CostCenterKey) + value);
        monthCents.set(row.Period, monthCents.get(row.Period) + value);
      }
    }
  }
}
check(expectedKeys.size === 0, `OPEX detail source: missing FY2025 rows ${[...expectedKeys].join(', ')}`);
const asBn = cents => Number((Number(cents) / 1e11).toFixed(6));
const sourceBn = field => asBn(sourceCents.get(field));
const detail = sourceBn('OPEXActualVND');
check(control?.detailTotal === detail && data.totals?.opexActual === detail,
  `OPEX detail total must match FY2025 planning rows (${detail} VND bn)`);
// The annual OPEX total can tie even if a packet moves expense between closes.
const publishedMonths = Array.isArray(data.monthly) ? data.monthly : [];
check(publishedMonths.length === months.length, 'OPEX month checks require exactly twelve FY2025 packet rows');
for (const month of months) {
  const rows = publishedMonths.filter(row => row?.month === month);
  const expected = asBn(monthCents.get(month));
  check(rows.length === 1 && rows[0].actual?.opex === expected,
    `OPEX actual ${month} must match FY2025 planning source (${expected} VND bn)`);
}
// Page 2 draws every bar directly from this packet, in the given order.
const plottedCenters = Array.isArray(data.opexByCostCenter) ? data.opexByCostCenter : [];
check(plottedCenters.length === centers.length, 'OPEX cost-center chart requires exactly five plotted cost centers');
for (const center of centers) {
  const bars = plottedCenters.filter(row => row?.name === center);
  const expected = asBn(costCenterCents.get(center));
  check(bars.length === 1 && bars[0].actual === expected,
    `OPEX cost-center chart ${center} must match FY2025 planning source (${expected} VND bn)`);
}
check(plottedCenters.every((row, i) => i === 0 || plottedCenters[i - 1]?.actual >= row?.actual),
  'OPEX cost-center chart must be ordered by descending expense; equal amounts may appear in either order');
const renderedCategories = Array.isArray(data.opexByCategory) ? data.opexByCategory : [];
check(renderedCategories.length === categories.size, 'OPEX four expense categories are required');
// OpexSection's people-cost ratio sums the first three rendered entries.
check([...categories.keys()].every((category, i) => renderedCategories[i]?.name === category),
  'OPEX category order for people-cost share must be Salary, Bonus, Benefits, then Non-People OPEX');
for (const [category, field] of categories) {
  const values = renderedCategories.filter(row => row?.name === category);
  check(values.length === 1 && values[0].actual === sourceBn(field),
    `OPEX ${category} must match FY2025 planning source (${sourceBn(field)} VND bn)`);
}

if (hasOwner) {
  const gap = detail - canonical;
  const delta = Number(gap.toFixed(6));
  // Same 0.01bn synthetic check as build_page2_data.mjs, not approval of an account mapping.
  const modelStatus = Math.abs(gap) <= 0.01 ? 'PASS' : 'OPEN';
  check(control?.reconciliationDelta === delta && control?.status === modelStatus,
    `OPEX synthetic reconciliation must be ${modelStatus} at the governed gap ${delta} VND bn`);
}
console.log(`PAGE_2_${evidenceOnly ? 'EVIDENCE' : 'DATA'}_QA = ${failures.length ? 'FAIL' : 'PASS'}`);
console.log(`LIVE_FORECAST_ACCURACY_GATE = ${externalOpen ? 'OPEN (external evidence pending)' : 'UNVERIFIED'}`);
console.log(`OPEX_RECONCILIATION_GATE = ${control?.status ?? 'UNVERIFIED'} (synthetic)`);
const display = n => typeof n === 'number' && Number.isFinite(n) ? n.toFixed(4) : 'unavailable';
console.log(`OPEX detail=${display(control?.detailTotal)} vs canonical=${display(control?.canonicalTotal)} (delta=${display(control?.reconciliationDelta)} VND bn)`);
if (failures.length) {
  console.error(failures.map((failure) => `- ${failure}`).join('\n'));
  process.exitCode = 1;
}
