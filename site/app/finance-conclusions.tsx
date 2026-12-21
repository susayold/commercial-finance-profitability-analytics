/// <reference types="vite/client" />
'use client';
import { ArrowUpRight, CheckCircle2, AlertCircle } from 'lucide-react';
import './finance-conclusions.css';
import cashOwner from '../data/generated/page7-cash-wc.json';
import coreReceivables from '../../data/finance_model/final_v1/fact_ar_snapshot.csv?raw';
import corePayables from '../../data/finance_model/final_v1/fact_ap_snapshot.csv?raw';
import dashboardOwner from '../data/dashboard_snapshot.json';
import commercialOwner from '../data/generated/page3-commercial.json';
import performanceOwner from '../data/generated/page2-performance.json';
import costingOwner from '../data/generated/page5-costing.json';
import dashboardPlanOwner from '../data/generated/page10-dashboard.json';
import resourceOpexSource from '../../data/finance_model/final_v1/fact_opex_headcount.csv?raw';
import resourceCapexSource from '../../data/finance_model/final_v1/fact_capex.csv?raw';
import resourceCapexPacket from '../data/generated/page6-resources.json';

function readResourceCapexClose(csv: string) {
  const columns = ['Period', 'CompanyKey', 'ProjectKey', 'ApprovalStatus', 'Decision', 'EvidenceClass', 'SourceSystem'];
  const [header, ...lines] = csv.trim().split(/\r?\n/).map(line => line.split(','));
  if (columns.some(col => header.filter(value => value === col).length !== 1) ||
      resourceCapexPacket.sourceFile !== 'data/finance_model/final_v1/fact_capex.csv') return null;
  const at = Object.fromEntries(columns.map(col => [col, header.indexOf(col)]));
  const packet = new Map(resourceCapexPacket.projects.map(row => [row.id, row]));
  const ids = Array.from({ length: 6 }, (_, i) => `P-00${i+1}`);
  if (resourceCapexPacket.projects.length !== ids.length || !ids.every(id => packet.has(id))) return null;
  const byProject = new Map<string, { status: string; decision: string }>();
  for (const row of lines) {
    if (row[at.Period] !== '2025-12' || row[at.CompanyKey] !== 'VN') continue;
    const id = row[at.ProjectKey], status = row[at.ApprovalStatus], decision = row[at.Decision];
    if (row.length !== header.length || byProject.has(id) || packet.get(id)?.status !== status ||
        row[at.EvidenceClass] !== 'SIMULATED' || row[at.SourceSystem] !== 'synthetic_capex' ||
        !['APPROVED', 'PENDING'].includes(status) || !['Proceed', 'Review'].includes(decision) ||
        (decision === 'Proceed' && status !== 'APPROVED')) return null;
    byProject.set(id, { status, decision });
  }
  if (byProject.size !== ids.length || !ids.every(id => byProject.has(id))) return null;
  const approved = [...byProject.values()].filter(row => row.status === 'APPROVED').length;
  const pending = ids.length - approved;
  if (resourceCapexPacket.capexPortfolio.approvedCount !== approved ||
      resourceCapexPacket.capexPortfolio.pendingCount !== pending) return null;
  return { byProject, approved, pending, reviewIds: ids.filter(id => byProject.get(id)?.decision === 'Review') };
}

export const resourceCapexClose = readResourceCapexClose(resourceCapexSource);

// REC-04: the published FY2025 Base DSO (38 days) plus five days, not the replayed closing assumption.
export const rec04DsoCeiling = 38 + 5;
export const cashReceivablesDec = (() => {
  const fields = ['MonthStart', 'CustomerKey', 'ClosingARVND', 'Aging0_30VND', 'Aging31_60VND', 'Aging61PlusVND', 'DSODays', 'EvidenceClass'];
  const [header, ...records] = coreReceivables.trim().split(/\r?\n/).map(line => line.split(','));
  if (fields.some(field => header.filter(col => col === field).length !== 1)) return null;
  const ix = Object.fromEntries(fields.map(field => [field, header.indexOf(field)]));
  const pending = new Set(Array.from({length:10}, (_, i) => `CUS${String(i+1).padStart(2,'0')}`));
  const money = (text: string) => {
    if (!/^\d+(?:\.\d{1,2})?$/.test(text ?? '')) return null;
    const [vnd, cents = ''] = text.split('.');
    return BigInt(vnd + cents.padEnd(2, '0'));
  };
  const toBn = (cents: bigint) => cents < 0n
    ? -Number((-cents + 50_000_000n) / 100_000_000n) / 1000
    : Number((cents + 50_000_000n) / 100_000_000n) / 1000;
  let ar = 0n, ar0 = 0n, ar31 = 0n, ar61 = 0n;
  for (const row of records) {
    if (row[ix.MonthStart] !== '2025-12-01') continue;
    if (row.length !== header.length || !pending.delete(row[ix.CustomerKey]) || row[ix.EvidenceClass] !== 'SIMULATED' ||
        !/^\d+$/.test(row[ix.DSODays]) || Number(row[ix.DSODays]) !== cashOwner.dso) return null;
    const first = money(row[ix.Aging0_30VND]), second = money(row[ix.Aging31_60VND]), last = money(row[ix.Aging61PlusVND]), total = money(row[ix.ClosingARVND]);
    if (first === null || second === null || last === null || total === null ||
        [[first, 55n], [second, 25n], [last, 20n]].some(([amount, share]) =>
          amount * 100n - total * share > 50n || total * share - amount * 100n > 50n)) return null;
    ar += total; ar0 += first; ar31 += second; ar61 += last;
  }
  const {dso, dioProxy, dpo, ccc, operatingWcBn} = cashOwner;
  const dec = Array.isArray(cashOwner.cccTrend) ? cashOwner.cccTrend.at(-1) : undefined;
  // Match the separate December inventory owner (already tied to 12 raw SKUs at release)
  // plus the four exact supplier closing rows before using the net position.
  const baseRevenue = dashboardPlanOwner.base.revenue, inventory = cashOwner.inventoryDec;
  const inv = inventory?.totalVnd;
  const apFields = ['MonthStart', 'SupplierKey', 'ClosingAPVND', 'EvidenceClass'];
  const [apHead, ...apRows] = corePayables.trim().split(/\r?\n/).map(line => line.split(','));
  if (apFields.some(field => apHead.filter(col => col === field).length !== 1)) return null;
  const apIx = Object.fromEntries(apFields.map(field => [field, apHead.indexOf(field)]));
  const suppliers = new Set(['SUP1', 'SUP2', 'SUP3', 'SUP4']);
  let ap = 0n;
  for (const row of apRows) {
    if (row[apIx.MonthStart] !== '2025-12-01') continue;
    const amount = money(row[apIx.ClosingAPVND]);
    if (row.length !== apHead.length || !suppliers.delete(row[apIx.SupplierKey]) ||
        row[apIx.EvidenceClass] !== 'SIMULATED' || amount === null) return null;
    ap += amount;
  }
  if (pending.size || suppliers.size || ar > BigInt(Number.MAX_SAFE_INTEGER) || ap > BigInt(Number.MAX_SAFE_INTEGER) ||
      [dso, dioProxy, dpo, ccc, operatingWcBn, baseRevenue, inv].some(value => !Number.isFinite(value)) ||
      baseRevenue <= 0 || inv < 0 || !Number.isSafeInteger(Math.round(inv * 100)) ||
      inventory?.period !== '2025-12' || inventory.skuCount !== 12 ||
      toBn(ar) !== cashOwner.arBn || toBn(ar61) !== cashOwner.ar61PlusBn || toBn(ap) !== cashOwner.apBn ||
      ccc !== dso + dioProxy - dpo || dec?.month !== '2025-12' || dec.dso !== dso || dec.dioProxy !== dioProxy ||
      dec.dpo !== dpo || dec.ccc !== ccc) return null;
  const inventoryCents = BigInt(Math.round(inv * 100));
  if (toBn(inventoryCents) !== cashOwner.inventoryBn || toBn(ar+inventoryCents-ap) !== operatingWcBn) return null;
  return {dso, dioProxy, dpo, ccc, arBn: toBn(ar), ar0Bn: toBn(ar0), ar31Bn: toBn(ar31), ar61Bn: toBn(ar61),
    inventoryBn: toBn(inventoryCents), apBn: toBn(ap), ar31PlusBn: toBn(ar31+ar61),
    operatingWcBn, assetsBn: toBn(ar + inventoryCents),
    wcRevenuePct: operatingWcBn / baseRevenue * 100};
})();
// Page 10 drills into the same December closing position. Do not show a stale
// copied packet beside its verified Page 7 source.
export const dashboardWorkingCapitalClose = (() => {
  const close = cashReceivablesDec, packet = dashboardPlanOwner.cash;
  if (!close || packet?.operatingWc !== close.operatingWcBn || packet?.ar61Plus !== close.ar61Bn ||
      !Array.isArray(packet.waterfall) || packet.waterfall.length !== 3) return null;
  const bridge = [['AR', close.arBn], ['Inventory', close.inventoryBn], ['AP', -close.apBn]] as const;
  return bridge.every(([label,value], i) => packet.waterfall[i]?.label === label && packet.waterfall[i]?.value === value)
    ? close : null;
})();
export const cashReceivablesReview = !cashReceivablesDec ? 'December modeled DSO is unavailable; verify the closing inputs.'
  : cashReceivablesDec.dso > rec04DsoCeiling
    ? `December modeled DSO is ${cashReceivablesDec.dso} days, ${cashReceivablesDec.dso - rec04DsoCeiling} above the ${rec04DsoCeiling}-day ceiling. Review the model assumption at the weekly cash call.`
    : cashReceivablesDec.dso === rec04DsoCeiling
      ? `December modeled DSO is at the ${rec04DsoCeiling}-day ceiling, not above it.`
      : `December modeled DSO is ${cashReceivablesDec.dso} days, below the ${rec04DsoCeiling}-day ceiling; this does not clear invoice follow-up.`;

const costing = costingOwner.fy2025;
const displayedCostVarianceM = Number.isFinite(costing.totalVarianceVnd)
  ? Number((costing.totalVarianceVnd / 1e6).toFixed(1)) : null;
const dashboardCostVarianceLabel = displayedCostVarianceM === null ? 'Modeled cost variance unavailable'
  : `${displayedCostVarianceM > 0 ? '+' : displayedCostVarianceM < 0 ? '−' : ''}VND ${Math.abs(displayedCostVarianceM).toFixed(1)}m modeled cost variance`;
const dashboardMaterialShareLabel = Number.isFinite(costing.materialSharePct) &&
  Number.isFinite(costing.totalVarianceVnd) && costing.totalVarianceVnd !== 0
  ? `The 36-SKU rehearsal assigns ${costing.materialSharePct.toFixed(1)}% of its cost variance to a material-price bucket by design.`
  : 'The modeled material-price share is unavailable.';
const modeledCostingBuckets = [
  { label: 'material price', amount: costing.materialPriceVarianceVnd, share: costing.materialSharePct },
  { label: 'usage/yield', amount: costing.usageYieldVarianceVnd, share: costing.usageSharePct },
  { label: 'conversion residual', amount: costing.conversionVarianceVnd, share: costing.conversionSharePct },
];
const largestModeledCostingBucket = modeledCostingBuckets.reduce((largest, current) =>
  Math.abs(current.amount) > Math.abs(largest.amount) ? current : largest);
const costBucketShares = modeledCostingBuckets.map(({ label, share }) =>
  `${share.toLocaleString('en-US', { maximumFractionDigits: 2 })}% ${label}`).join(' · ');
const costBucketAmounts = modeledCostingBuckets.map(({ label, amount }) =>
  `VND ${(amount / 1e6).toFixed(1)}m ${label}`).join(' · ');

function costingHalfYearReadout(rows: typeof costingOwner.monthly) {
  const unavailable = {
    summary: 'H2 variance comparison unavailable',
    detail: 'Reconcile all 12 FY2025 modeled COGS periods before comparing the timing of variances.',
  };
  if (rows.length !== 12 || !rows.every((row, i) => row?.period === `2025-${String(i + 1).padStart(2, '0')}` &&
      [row.standardCogsVnd, row.actualCogsVnd, row.totalVarianceVnd].every(Number.isFinite) &&
      Math.abs(row.actualCogsVnd - row.standardCogsVnd - row.totalVarianceVnd) < 1)) return unavailable;
  const sum = (items: typeof rows) => items.reduce((total, row) => total + row.totalVarianceVnd, 0);
  const h1 = sum(rows.slice(0, 6)), last = rows.slice(6), h2 = sum(last);
  const change = h2 - h1;
  const amount = (value: number) => {
    const m = Math.abs(value) / 1e6;
    return m > 0 && m < 0.05 ? 'less than VND 0.1m' : `VND ${m.toFixed(1)}m`;
  };
  const rate = h1 > 0 && change !== 0 && Math.abs(change / h1 * 100) >= 0.05
    ? `${change > 0 ? '+' : '−'}${Math.abs(change / h1 * 100).toFixed(1)}%`
    : null;
  if (change <= 0) return {
    summary: change === 0 ? 'No net H2 variance change vs H1' : `H2 variance ${rate ?? `lower by ${amount(change)}`} vs H1`,
    detail: change === 0
      ? 'The six-month modeled variance total is unchanged. Compare individual months before attributing causes.'
      : 'Modeled variance is lower in H2; this is not evidence of realized savings. Compare individual months before attributing causes.',
  };
  const peak = Math.max(...last.map(row => row.totalVarianceVnd));
  const peaks = last.filter(row => row.totalVarianceVnd === peak);
  const others = last.filter(row => row.totalVarianceVnd !== peak);
  const names = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const peakLabel = peaks.length === last.length ? 'All six H2 months'
    : peaks.map(row => names[Number(row.period.slice(5)) - 7]).join(' and ');
  const restGap = (sum(others) * 6 - h1 * others.length) / 6;
  return {
    summary: `H2 variance ${rate ?? `higher by ${amount(change)}`} vs H1`,
    detail: `${peakLabel} ${peaks.length === 1 ? 'was' : 'were each'} ${amount(peak - h1 / 6)} above the H1 monthly average.` +
      (others.length ? ` The remaining ${others.length} ${others.length === 1 ? 'month was' : 'months were'} ${restGap === 0
        ? 'in line with' : `${amount(restGap)} ${restGap > 0 ? 'above' : 'below'}`} the same-length H1 benchmark.` : '') +
      ' Check input and close timing before assigning causes.',
  };
}
const costingTimeProfile = costingHalfYearReadout(costingOwner.monthly);

const { actualRevenue, budgetRevenue, forecastRevenue, priorRevenue } = performanceOwner.totals;
const salesComparisons = [
  ['budget', budgetRevenue],
  ['forecast', forecastRevenue],
  ['prior year', priorRevenue],
] as const;
function simulatedSalesComparison(label: string, comparator: number) {
  if (!Number.isFinite(actualRevenue) || !Number.isFinite(comparator) || comparator <= 0) return `${label}: comparison unavailable`;
  const delta = actualRevenue - comparator;
  if (Math.abs(delta) < 0.005) return `${label}: in line at shown precision`;
  const percent = Math.abs(delta / comparator) * 100;
  return `${label}: VND ${Math.abs(delta).toFixed(2)}bn ${delta > 0 ? 'above' : 'below'} (${percent < 0.05 ? '<0.1' : percent.toFixed(1)}%)`;
}

const fmtGtn = (value: number) => value.toFixed(2);
const { grossSales: commercialGross, revenue: commercialNet, gtnLeakage: commercialDeductions } = commercialOwner.totals;
const commercialGtnReady = [commercialGross, commercialNet, commercialDeductions].every(Number.isFinite)
  && commercialGross > 0 && Math.abs(commercialGross - commercialNet - commercialDeductions) < 1e-9;
const marketplaceGtn = commercialOwner.channels.find(row => row.channelKey === 'CH03');
const marketplaceGtnLabel = marketplaceGtn && Number.isFinite(marketplaceGtn.grossSales)
  && marketplaceGtn.grossSales > 0 && Number.isFinite(marketplaceGtn.gtnLeakage)
  ? ` and ${fmtGtn(marketplaceGtn.gtnLeakage / marketplaceGtn.grossSales * 100)}% gross-to-net leakage`
  : '';

export function channelMarginCheck(row: { cm: number; hurdle: number }) {
  if (!Number.isFinite(row.cm) || !Number.isFinite(row.hurdle)) return 'unverified';
  return row.cm >= row.hurdle ? 'pass' : 'fail';
}
const channelsMeetingHurdle = commercialOwner.channels.filter(row => channelMarginCheck(row) === 'pass');
const otherChannelsBelow = commercialOwner.channels.filter(row => row.channelKey !== 'CH03' && channelMarginCheck(row) === 'fail');
// Both Dashboard surfaces must agree with the complete Page 3 owner cohort.
export const dashboardChannelHurdleReadout = (() => {
  const rows = commercialOwner.channels;
  const expected = ['CH01', 'CH02', 'CH03', 'CH04', 'CH05'];
  if (!Array.isArray(rows) || rows.length !== expected.length ||
      !expected.every(id => rows.filter(row => row?.channelKey === id).length === 1) ||
      !rows.every(row => Number.isFinite(row.netRevenue) && row.netRevenue > 0 &&
        Number.isFinite(row.contribution) && channelMarginCheck(row) !== 'unverified' &&
        Math.abs(row.cm - row.contribution / row.netRevenue * 100) < 1e-9)) return null;
  const below = rows.filter(row => channelMarginCheck(row) === 'fail').length;
  return dashboardPlanOwner.commercial?.channelsBelowCmHurdle === below
    ? { below, count: rows.length } : null;
})();
const clearedChannelNames = channelsMeetingHurdle.map(row => row.channel).join(' and ');
const remainingChannelNames = otherChannelsBelow.map(row => row.channel).join(', ');

export const promotionCaseSummary = (() => {
  const rows = commercialOwner.promotions;
  if (rows.length !== 8 || new Set(rows.map(row => row?.event)).size !== rows.length ||
      !rows.every(row => /^E0[1-8]$/.test(row?.event) && row.evidence === 'SIMULATED_DERIVED' &&
        [row.spend, row.incrementalContribution, row.roi].every(Number.isFinite) && row.spend > 0 &&
        (row.decision === 'APPROVE_WITH_GUARDRAIL' || row.decision === 'REJECT') &&
        Math.abs(row.roi - row.incrementalContribution / row.spend * 100) <= 0.0001)) return null;
  return {
    count: rows.length,
    approved: rows.filter(row => row.decision === 'APPROVE_WITH_GUARDRAIL').length,
    rejected: rows.filter(row => row.decision === 'REJECT').length,
    negative: rows.filter(row => row.incrementalContribution < 0).map(row => row.event).sort(),
  };
})();
function pricingCaseReadout(rows: typeof commercialOwner.pricing) {
  if (!Array.isArray(rows) || !rows.length || new Set(rows.map(row => row?.id)).size !== rows.length ||
      !rows.every(row => row && typeof row.id === 'string' && row.id.trim() &&
        typeof row.channel === 'string' && row.channel.trim() && Number.isFinite(row.contributionDelta * 1000) &&
        Number.isFinite(row.contributionDelta))) {
    return { summary: 'Modeled pricing contributions unavailable', detail: 'Verify the pricing cases above before comparing outcomes or making a price decision.' };
  }
  const positive = rows.filter(row => row.contributionDelta > 0);
  const negative = rows.filter(row => row.contributionDelta < 0);
  const netZero = rows.length - positive.length - negative.length;
  const describe = (label: string, extreme: number, cases: typeof rows) => {
    const names = cases.filter(row => row.contributionDelta === extreme).map(row => `${row.id} ${row.channel}`).join(' and ');
    const amount = Math.abs(extreme) * 1000;
    const value = amount < 0.05 ? 'less than VND 0.1m' : `VND ${amount.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}m`;
    return `${label}: ${names} (${value}). `;
  };
  const extrema = (positive.length ? describe('Largest modeled increase', Math.max(...positive.map(row => row.contributionDelta)), positive) : '')
    + (negative.length ? describe('Largest modeled decline', Math.min(...negative.map(row => row.contributionDelta)), negative) : '');
  return {
    summary: `${positive.length} positive · ${negative.length} negative${netZero ? ` · ${netZero} unchanged` : ''} modeled contribution changes`,
    detail: `${extrema}This comparison is not a price recommendation. Apply the case screens above and verify realized volume and fee-inclusive costs before rollout.`,
  };
}
const pricingCases = pricingCaseReadout(commercialOwner.pricing);


function downsideCashDriverReadout() {
  const bridge = dashboardOwner.liquidityCashBridge;
  const unavailable = 'Reconcile the FY2026 Base-to-Downside cash bridge before ranking adverse drivers.';
  if (!bridge || !Array.isArray(dashboardOwner.liquidity) || ![bridge.baseEndingCashVndM, bridge.downsideEndingCashVndM, bridge.netRevolverVndM].every(Number.isFinite)) return unavailable;
  const drivers = [
    ['operating cash before separate working-capital use', bridge.operatingCashVndM],
    ['additional CAPEX', bridge.capexVndM],
    ['additional working-capital use', bridge.workingCapitalVndM],
    ['additional interest', bridge.interestVndM],
    ['additional scheduled principal', bridge.termPrincipalVndM],
  ] as const;
  const endings = ['Base', 'Downside'].map(scenario => dashboardOwner.liquidity.find(row =>
    row.scenario === scenario && row.month === '2026-12')?.endingCash ?? NaN);
  const driverTotal = drivers.reduce((sum, [, value]) => sum + value, 0);
  if (!drivers.every(([, value]) => Number.isFinite(value)) ||
      !endings.every(Number.isFinite) ||
      Math.abs(bridge.baseEndingCashVndM - endings[0]) > 0.01 ||
      Math.abs(bridge.downsideEndingCashVndM - endings[1]) > 0.01 ||
      Math.abs(bridge.baseEndingCashVndM + driverTotal + bridge.netRevolverVndM - bridge.downsideEndingCashVndM) > 0.01) return unavailable;
  const largest = Math.min(0, ...drivers.map(([, value]) => value));
  if (!largest) return 'No adverse item appears in the reconciled modeled FY2026 bridge before revolver financing.';
  const names = drivers.filter(([, value]) => value === largest).map(([label]) => label);
  return `Largest adverse modeled ${names.length === 1 ? 'item' : 'items'} before revolver financing: ${names.join(' and ')} (${names.length > 1 ? 'each ' : ''}−VND ${(Math.abs(largest) / 1000).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 5 })}bn).`;
}

const inventoryRanks = ['first', 'second', 'third', 'fourth', 'fifth'];
const flaggedTopRanks = cashOwner.inventoryDec.topFive.flatMap((row, i) => row.slowMoving ? [`${row.sku} ranks ${inventoryRanks[i]}`] : []);

// A shared FY2025/VN resource-planning view, not the core management P&L.
function readResourceOpexTiming(csv: string) {
  const centers = new Map([['CC-OPS','Operations'], ['CC-SALES','Sales'], ['CC-MKT','Marketing'], ['CC-IT','Technology'], ['CC-FIN','Finance']]);
  const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
  const [header, ...lines] = csv.trim().split(/\r?\n/).map(line => line.split(','));
  const keys = ['Period','CompanyKey','CostCenterKey','Function','SourceSystem','EvidenceClass','OPEXActualVND','NonPayrollOPEXVND','PayrollVND','BenefitsVND','BonusVND'];
  if (keys.some(key => header.filter(field => field === key).length !== 1)) return null;
  const at = Object.fromEntries(keys.map(key => [key, header.indexOf(key)]));
  const readCents = (raw: string) => {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw ?? '');
    if (!match) return NaN;
    const cents = Number(`${match[1]}${match[2]}${(match[3] ?? '').padEnd(2, '0')}`);
    return Number.isSafeInteger(cents) ? cents : NaN;
  };
  const pending = new Set(months.flatMap(period => [...centers.keys()].map(center => `${period}/${center}`)));
  const monthly = months.map(() => ({ actual: 0, nonPayroll: 0, people: 0 }));
  const centerChange = new Map([...centers.values()].map(name => [name, 0]));
  for (const row of lines) {
    const period = row[at.Period];
    if (!period?.startsWith('2025-')) continue;
    const center = row[at.CostCenterKey], name = centers.get(center);
    if (!name || row.length !== header.length || !pending.delete(`${period}/${center}`) ||
        row[at.CompanyKey] !== 'VN' || row[at.Function] !== name || row[at.SourceSystem] !== 'synthetic_planning' ||
        row[at.EvidenceClass] !== 'SIMULATED') return null;
    const [actual,nonPayroll,payroll,benefits,bonus] = ['OPEXActualVND','NonPayrollOPEXVND','PayrollVND','BenefitsVND','BonusVND']
      .map(field => readCents(row[at[field]]));
    const people = payroll + benefits + bonus;
    if (![actual,nonPayroll,people].every(Number.isSafeInteger) || Math.abs(actual - nonPayroll - people) > 2) return null;
    const i = months.indexOf(period);
    monthly[i].actual += actual; monthly[i].nonPayroll += nonPayroll; monthly[i].people += people;
    centerChange.set(name, (centerChange.get(name) ?? 0) + (i < 3 ? -nonPayroll : i >= 9 ? nonPayroll : 0));
  }
  if (pending.size || monthly.some(row => row.actual < 0 || !Object.values(row).every(Number.isSafeInteger))) return null;
  const quarter = (rows: typeof monthly) => rows.reduce((sum,row) => ({
    actual: sum.actual + row.actual, nonPayroll: sum.nonPayroll + row.nonPayroll, people: sum.people + row.people,
  }), { actual: 0, nonPayroll: 0, people: 0 });
  const q1 = quarter(monthly.slice(0,3)), q4 = quarter(monthly.slice(9));
  const actual = q4.actual - q1.actual, nonPayroll = q4.nonPayroll - q1.nonPayroll, people = q4.people - q1.people;
  if (![q1.actual,q4.actual,actual,nonPayroll,people,...centerChange.values()].every(Number.isSafeInteger)) return null;
  const positive = [...centerChange].filter(([,change]) => change > 0).sort((a,b) => b[1]-a[1]);
  const cutoff = positive[Math.min(positive.length-1,1)]?.[1] ?? Infinity;
  return {
    monthlyBn: monthly.map(row => row.actual / 1e11), q1Bn: q1.actual / 1e11, q4Bn: q4.actual / 1e11,
    actualM: actual / 1e8, nonPayrollM: nonPayroll / 1e8, peopleM: people / 1e8,
    rate: q1.actual > 0 ? actual / q1.actual * 100 : null,
    share: actual > 0 && nonPayroll > 0 ? nonPayroll / actual * 100 : null,
    leaders: positive.filter(([,change]) => change >= cutoff),
  };
}

const resourceOne = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function signedResourceOpex(value: number | null, unit: string) {
  if (value === null) return 'Unavailable';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const size = Math.abs(value);
  return value !== 0 && size < 0.05 ? `${sign}(<0.1${unit})` : `${sign}${resourceOne(size)}${unit}`;
}
const resourceTiming = readResourceOpexTiming(resourceOpexSource);
const resourceRate = signedResourceOpex(resourceTiming?.rate ?? null, '%');
const resourceTimingTitle = !resourceTiming ? 'FY2025 quarter movement is unavailable.' : resourceTiming.actualM === 0
  ? 'Q4 matches Q1 in total modeled planning OPEX.'
  : `Modeled FY2025 Q4 planning OPEX is VND ${resourceOne(Math.abs(resourceTiming.actualM))}m ${resourceTiming.actualM > 0 ? 'above' : 'below'} Q1.`;
const resourceTimingShare = resourceTiming?.share != null ? ` Non-payroll accounts for ${resourceOne(resourceTiming.share)}% of the modeled net increase.` : '';
const tiedResourceLeaders = !!resourceTiming && resourceTiming.leaders.length >= 2 &&
  resourceTiming.leaders[0][1] === resourceTiming.leaders[1][1];
const resourceTimingAction = !resourceTiming
  ? 'Verify all FY2025 monthly cost-center rows before assigning a spend priority.'
  : resourceTiming.share !== null && resourceTiming.leaders.length
    ? `Review the largest positive modeled non-payroll changes${tiedResourceLeaders ? ' (joint leaders)' : ''}: ${resourceTiming.leaders.map(([name,cents]) => `${name} (+VND ${resourceOne(cents / 1e8)}m)`).join(', ')}. Verify invoices, commitments and timing before assigning causes or changing budgets.`
    : 'Verify invoice and commitment timing before treating this modeled comparison as savings or assigning a cost-center priority.';
export const resourceOpexReport = {
  timing: resourceTiming,
  rate: resourceRate,
  text: resourceTimingTitle + resourceTimingShare,
  action: resourceTimingAction,
};

const dashboardPlanShowsGrowth = dashboardPlanOwner.plan.length === 3 &&
  dashboardPlanOwner.plan.every(({ year, revenue, ebitda }, i, rows) =>
    year === String(2026 + i) && Number.isFinite(revenue) && Number.isFinite(ebitda) &&
    (i === 0 || (revenue > rows[i-1].revenue && ebitda > rows[i-1].ebitda)));
const dashboardPlanHasNegativeEbitda = dashboardPlanOwner.plan.some(({ ebitda }) =>
  Number.isFinite(ebitda) && ebitda < 0);
const dashboardPlanReadout = dashboardPlanHasNegativeEbitda
  ? 'The Base planning path includes negative modeled EBITDA proxy. Review the annual earnings before committing funds.'
  : dashboardPlanShowsGrowth
    ? 'The Base planning path shows modeled revenue and earnings growth.'
    : 'The Base planning path shows modeled revenue and EBITDA proxy by year. Check both before assuming growth.';

const reports = {
  "executive": {
    "headline": "Approve the Base plan, with explicit cash and margin conditions.",
    "verdict": "Base is the operating anchor, not an unconditional growth target. Manage the downside before committing incremental spending, and promote Upside only after operating performance supports it.",
    "findings": [
      [
        "Base economics",
        "VND 82.51bn revenue · 15.63% EBITDA proxy margin",
        "Base combines VND 26.92bn gross profit with VND 12.90bn EBITDA proxy. This supports a planning case with a positive operating cushion, provided controllable costs and working capital remain disciplined."
      ],
      [
        "Downside asymmetry",
        "Revenue −6.8% · EBITDA proxy −72.9% vs Base",
        "Downside revenue falls to VND 76.91bn while EBITDA proxy falls to VND 3.49bn; margin compresses to 4.54%. A relatively small sales shock can destroy a much larger share of modeled earnings. Volume growth alone is not a sufficient decision criterion."
      ],
      [
        "Cash conversion",
        "54 days Base → 68 days Downside",
        "Downside assumes a 14-day longer cash-conversion cycle. That flags timing risk, but does not establish that more cash is tied up. Reconcile receivables, inventory and payables before committing to growth."
      ],
      [
        "Upside opportunity",
        "VND 17.45bn EBITDA proxy · 48-day CCC",
        "Upside shows what a favorable combination of margin, revenue and cash conversion can deliver. It is a conditional opportunity, not a guaranteed result or a reason to pre-commit the spending envelope."
      ],
      [
        "Capital allocation",
        "VND 4.35bn fixed promotion budget",
        "The VND 55m modeled incremental contribution assumes the full fixed-budget proposal, including the VND 100m Modern Trade increase. Modern Trade’s 24.71% channel CM misses the 25% hurdle; VND 55m is not an estimate for a revised allocation that withholds the increase."
      ]
    ],
    "actions": [
      [
        "CFO / FP&A",
        "Retain Base; review margin and cash together.",
        "EBITDA proxy margin ≥15% and CCC ≤58 days; escalate if either fails for two consecutive reviews."
      ],
      [
        "Commercial Finance",
        "Review the proposed allocation. Hold the Modern Trade increase and stop negative-contribution campaigns.",
        "Release increases only after promotion ROI and channel CM both reach 25%; review at monthly close."
      ],
      [
        "AR / Supply-chain Finance",
        "Collect overdue balances and reduce slow inventory without cutting service.",
        "DSO no more than Base +5 days; service level ≥95%; review weekly."
      ]
    ],
    "note": "The financial outcomes are modeled using simulated inputs. EBITDA proxy is not statutory EBITDA, and the historical forecast test does not establish live forecast accuracy."
  },
  "performance": {
    "headline": "Compare revenue with each benchmark before drawing margin or performance conclusions.",
    "verdict": "Distinguish the canonical planning case from simulated management-close actuals. Review each revenue variance and the controllable-cost bridge before interpreting margin or issuing revised performance guidance.",
    "findings": [
      [
        "Sales performance",
        Number.isFinite(actualRevenue) ? `VND ${actualRevenue.toFixed(2)}bn simulated actual revenue` : "Simulated actual revenue unavailable",
        `FY2025 simulated actual vs ${salesComparisons.map(([label, comparator]) => simulatedSalesComparison(label, comparator)).join(' · ')}. Check the matched plan version before explaining any variance.`
      ],
      [
        "Gross margin",
        "33.27% simulated actual gross margin",
        "Actual gross profit of VND 26.65bn supports a margin of about 33.27%. Review the underlying price, volume, mix and COGS movements rather than assuming revenue misses automatically imply deteriorating gross margin."
      ],
      [
        "Operating leverage",
        "VND 12.13bn simulated actual EBITDA proxy",
        "Using actual gross profit less detailed OPEX of VND 14.52bn, the actual comparator produces about 15.15% EBITDA proxy margin. This is separate from the canonical Base result of VND 12.90bn and 15.63%."
      ],
      [
        "Commercial economics",
        "VND 18.06bn actual contribution · ~22.54% margin",
        "Contribution deducts commercial costs and measures a different economic lens from EBITDA proxy. It is useful for channel decisions, but must not be added to or deducted again from EBITDA proxy."
      ],
      [
        "Reconciliation priority",
        "+VND 496.2m detailed-to-core OPEX difference",
        "Detailed planning spend exceeds the core P&L implied controllable OPEX measure. Resolve timing, accounts and scope mappings with a documented bridge before claiming fully reconciled operating performance."
      ]
    ],
    "actions": [
      [
        "FP&A",
        "Bridge actual-to-budget and forecast variances by driver; separate volume, price and residual mix.",
        "Monthly close; compare like-for-like periods and versions."
      ],
      [
        "Finance Control",
        "Map detailed OPEX to core P&L and resolve the open difference.",
        "Require zero unexplained balance before accepting the bridge."
      ],
      [
        "Commercial Finance",
        "Investigate contribution-margin leakage by customer, channel and SKU.",
        "Prioritize the largest unfavorable contribution movements; validate actions after close."
      ]
    ],
    "note": "Actual, budget and forecast figures here are simulated ledger comparators. They are not historical financial statements of a real employer."
  },
  "commercial": {
    "headline": "Review the fixed-budget proposal against both commercial hurdles.",
    "verdict": `${clearedChannelNames ? `Channels meeting their modeled CM hurdles: ${clearedChannelNames}.` : 'No channel is confirmed to meet its modeled CM hurdle.'} Review channel and promotion economics before funding additional volume.`,
    "findings": [
      [
        "Channel economics",
        marketplaceGtn && channelMarginCheck(marketplaceGtn) !== 'unverified'
          ? `Marketplace ${fmtGtn(marketplaceGtn.cm)}% CM vs ${fmtGtn(marketplaceGtn.hurdle)}% hurdle`
          : "Marketplace channel CM not verified",
        `Review Marketplace costs and pricing with its ${marketplaceGtn && Number.isFinite(marketplaceGtn.feeRate) ? `${fmtGtn(marketplaceGtn.feeRate)}% ` : ''}stated fee assumption${marketplaceGtnLabel}. ${remainingChannelNames ? `Other channels below their own hurdles: ${remainingChannelNames}.` : 'Review the row-level table for other channel screens.'}`
      ],
      [
        "Revenue quality",
        commercialGtnReady ? `VND ${fmtGtn(commercialDeductions)}bn gross-to-net leakage` : "Gross-to-net basis unavailable",
        commercialGtnReady
          ? `The simulated sales ledger moves from VND ${fmtGtn(commercialGross)}bn gross sales to VND ${fmtGtn(commercialNet)}bn net revenue. Gross-to-net leakage is approximately ${fmtGtn((commercialGross - commercialNet) / commercialGross * 100)}% of gross sales. Review discounts and returns before describing gross revenue growth as value creation.`
          : "Verify gross sales, net revenue and deductions before drawing a revenue-quality conclusion."
      ],
      [
        "Promotion discipline",
        promotionCaseSummary
          ? `${promotionCaseSummary.approved} meet the modeled screen · ${promotionCaseSummary.rejected} rejected · ${promotionCaseSummary.negative.length} negative-contribution cases`
          : 'Promotion case outcomes unavailable',
        "Revenue lift does not prove positive contribution, and a positive contribution can still miss the 25% ROI hurdle. Meeting the modeled case screen is not approval to scale; verify incremental margins and post-event results."
      ],
      [
        "Pricing trade-offs",
        pricingCases.summary,
        pricingCases.detail
      ],
      [
        "Budget decision",
        "Modeled contribution change from the full proposal",
        "Review the contribution change and channel moves shown above. Keep total spend within the fixed envelope and release increases only after promotion ROI and channel contribution margin meet their hurdles. The modeled result is not approval to spend."
      ]
    ],
    "actions": [
      [
        "Commercial Finance",
        "Review the fixed-envelope proposal; hold increases until both hurdles clear.",
        "ROI ≥25% and CM ≥25%; review contribution impact at next close."
      ],
      [
        "Revenue Growth Manager",
        "Reject negative-contribution promotions; redesign below-hurdle cases.",
        "Use incremental contribution after fees, discounts and fulfillment rather than revenue lift alone."
      ],
      [
        "Channel Leads",
        "Audit Marketplace fees, discounts and returns; retest selective price changes.",
        "Monitor volume response, gross-to-net rate and contribution by channel."
      ]
    ],
    "note": "Channel and promotion results are simulated / derived. Budget uplift is a modeled estimate, not a realized business saving."
  },
  "profitability": {
    "headline": "Prioritize customers by after-working-capital contribution, not sales rank.",
    "verdict": "A high-revenue account is not automatically a high-value customer. Use a combined contribution and cash-cost view to decide whether to protect, renegotiate or selectively reduce account investment.",
    "findings": [
      [
        "Portfolio economics",
        "VND 103.2bn contribution → VND 100.1bn after WC cost",
        "The 24-customer rehearsal includes about VND 3.1bn of working-capital cost. The roughly 1.2-percentage-point margin impact shows why commercial value should be evaluated after funding receivables."
      ],
      [
        "Account exception",
        "C06: VND 14.4bn net sales · VND 1.75bn after-WC contribution",
        "The Modern Trade national account has only 14.58% contribution margin and approximately 89 days DSO. Its VND 350m working-capital cost lowers contribution from VND 2.10bn to VND 1.75bn; protect the relationship only with improved economics."
      ],
      [
        "Channel contrast",
        "D2C: lower modeled DSO; Modern Trade: higher modeled DSO",
        "D2C’s five accounts have modeled seven-day terms and group DSO of about seven days. Modern Trade’s group DSO is about 78 days. Both use synthetic AR and annual net sales, not observed time to collect."
      ],
      [
        "Concentration",
        "28.6% top-five gross sales share · 30.9% top-five after-WC contribution share",
        "Track gross-sales concentration separately from after-WC contribution in these 24 modeled accounts. Neither ranking measures credit exposure; use a separate receivables ranking for credit and collection reviews."
      ],
      [
        "Strategic accounts",
        "7 designated strategic accounts",
        "Strategic importance can justify a review rather than automatic rejection, but should not override the need for a documented margin and cash improvement plan."
      ]
    ],
    "actions": [
      [
        "Key Account Manager / Finance",
        "First verify SKU mix and unit costs: C06 COGS is 75.69% of net sales vs 58.00% for the other five FY2025 Modern Trade accounts combined. Validate trade and payment terms and service costs before renegotiating.",
        "Review post-WC contribution and DSO before protecting incremental volume."
      ],
      [
        "Commercial Finance",
        "Build quarterly customer value tiers based on after-WC contribution and concentration.",
        "Review changes in economic rank and cash-cost drivers."
      ],
      [
        "Sales / Credit Control",
        "Review high-value accounts with low modeled DSO and investigate higher-DSO contracts.",
        "Verify invoice aging and actual receipts before committing incremental volume or changing credit terms."
      ]
    ],
    "note": "This is a separate 24-customer synthetic rehearsal. Its results must not be aggregated with or forced to reconcile to the core management P&L."
  },
  "costing": {
    "headline": "Review the modeled cost split before attributing causes. Assess inventory exposure separately.",
    "verdict": "Verify supplier quotes, invoices and standard costs before attributing the cost variance or deciding on cuts. The inventory snapshot also warrants a targeted stock-quality action plan rather than an across-the-board inventory cut.",
    "findings": [
      [
        "Cost variance",
        "+VND 249.4m unfavorable · +3.92%",
        "The 36-SKU rehearsal compares VND 6.36bn standard COGS with VND 6.61bn modeled actual COGS. The modeled variance is adverse and calls for a driver-level investigation."
      ],
      [
        "Driver decomposition",
        costBucketShares,
        `${costBucketAmounts}. The largest modeled bucket by magnitude is ${largestModeledCostingBucket.label}. Conversion is the balance after the modeled price and yield allocations; it does not measure labor, overhead or procurement performance.`
      ],
      [
        "Time profile",
        costingTimeProfile.summary,
        costingTimeProfile.detail
      ],
      [
        "Inventory concentration",
        "SKU034: 91.76% of gross inventory in this layer",
        "The December costing snapshot contains VND 3.27bn gross inventory and VND 0.49bn modeled reserve. SKU034 dominates the balance; its extreme modeled DIO proxy is a stress signal requiring validation of sales run rate, stock grain and reserve assumptions."
      ],
      [
        "Control quality",
        "12 monthly bridges pass",
        "The costing bridge reconciles the modeled material, usage/yield and conversion components across all 12 periods. It does not demonstrate actual plant efficiency or verified procurement savings."
      ]
    ],
    "actions": [
      [
        "Procurement / Cost Finance",
        "Review material-price drivers, supplier options and standard-cost assumptions.",
        "Track material variance against standard at each close; separate price from usage effects."
      ],
      [
        "Operations",
        "Review yield, conversion assumptions and SKU-level variance.",
        "Investigate repeated unfavorable deviations before revising standards."
      ],
      [
        "Inventory / Supply Chain",
        "Review SKU034 demand, reserve policy and disposition options.",
        "Protect service level; verify modeled DIO and stock values before acting."
      ]
    ],
    "note": "The costing model is a standalone 36-SKU rehearsal, not the core COGS ledger. No plant BOM, purchase order or production-hour data is claimed."
  },
  "resources": {
    "headline": "Control non-payroll spend, protect productive capacity and resolve the OPEX bridge.",
    "verdict": "Do not infer savings or forecast accuracy from comparators derived from the same simulated Actual. Assess spending against an approved, independently set budget. To assess forecast accuracy, compare closed actuals with a forecast frozen before close. Reconcile resource-planning OPEX to the core P&L separately before reporting performance. Prioritize non-payroll commitments and independently review pending capital projects.",
    "findings": [
      [
        "Cost structure",
        "VND 14.516bn planning OPEX · 84.1% people cost",
        "People cost of about VND 12.20bn is the largest planning category, while non-payroll OPEX is about VND 2.31bn. Separate structural payroll commitments from controllable external spending when designing cost actions."
      ],
      [
        "Quarterly OPEX movement",
        resourceTiming?.rate == null ? "Q4 vs Q1 rate unavailable" : `Q4 OPEX ${resourceOpexReport.rate} vs Q1`,
        `${resourceOpexReport.text} ${resourceOpexReport.action}`
      ],
      [
        "Headcount",
        "87.7 average monthly headcount · 100 December closing",
        "Simulated closing headcount is 20 higher in December than January: +5 recorded net moves and +15 opening resets, not measured staffing demand. OPEX per average planning headcount measures cost intensity, not productivity; verify role-level workload, output and service needs before changing the plan."
      ],
      [
        "Capital allocation",
        "VND 6.55bn envelope · 58.74% modeled utilization",
        resourceCapexClose
          ? `Six projects account for VND 3.85bn of modeled deployment. December approval: ${resourceCapexClose.approved} approved, ${resourceCapexClose.pending} pending. ${resourceCapexClose.reviewIds.length ? 'Review before proceeding: ' + resourceCapexClose.reviewIds.join(', ') + '. ' : ''}Assumed payback does not establish an approved investment case.`
          : "Six projects account for VND 3.85bn of modeled deployment. December approval decisions are unavailable until the published packet ties to the six source rows. Assumed payback is not clearance."
      ],
      [
        "Unresolved OPEX bridge",
        "+VND 496.1m planning-to-core difference",
        "Planning OPEX is about VND 14.516bn versus VND 14.019bn in the core P&L. Document the account, timing and scope mapping; leave the difference open rather than inserting an unsupported adjustment."
      ]
    ],
    "actions": [
      [
        "Finance Control / FP&A",
        "Resolve the OPEX bridge with account-level mapping and review approval.",
        "Require a reconciled bridge and independently review exceptions."
      ],
      [
        "Cost Center Owners",
        "Review non-payroll commitments by vendor and business value.",
        "Review monthly; track cost versus service outcomes, not just reductions."
      ],
      [
        "Investment Committee",
        "Keep P-006 pending until its assumptions, funding and benefits are reviewed.",
        "Approve only after the project-level business case is documented."
      ]
    ],
    "note": "Resource allocation is a separate simulated planning layer. The OPEX bridge remains open; no realized employer cost savings are claimed."
  },
  "cash": {
    "headline": "Protect liquidity before pursuing growth; prioritize collections and inventory quality.",
    "verdict": "Base is supportable within the modeled stress assumptions, while the Downside path breaches minimum cash. Move from monthly reporting to early intervention on receivables, inventory and funding headroom.",
    "findings": [
      [
        "Cash tied up",
        cashReceivablesDec ? `VND ${cashReceivablesDec.operatingWcBn.toFixed(3)}bn operating working capital` : "December operating working capital unavailable",
        cashReceivablesDec
          ? `At Dec-2025, planning receivables of VND ${cashReceivablesDec.arBn.toFixed(3)}bn plus inventory of VND ${cashReceivablesDec.inventoryBn.toFixed(3)}bn less payables of VND ${cashReceivablesDec.apBn.toFixed(3)}bn give this closing balance, not FY2025 cash used or a cash-release target. The separate balance sheet and cash flow statement use different operating inputs.`
          : "Reconcile the December receivable snapshot before reporting the modeled closing position."
      ],
      [
        "Collection priority",
        cashReceivablesDec ? `VND ${cashReceivablesDec.ar61Bn.toFixed(3)}bn in the modeled AR 61+ bucket (20%)` : "December modeled AR buckets unavailable",
        `The 31+ buckets receive a fixed 45% allocation, not measured invoice age or days past due. ${cashReceivablesReview} Verify invoice due dates and cleared receipts before setting collection or credit priorities.`
      ],
      [
        "Inventory discipline",
        `VND ${(cashOwner.inventoryDec.slowVnd/1e9).toFixed(3)}bn modeled flagged slow-moving inventory`,
        `${flaggedTopRanks.length ? `Among the top five modeled closing balances, ${flaggedTopRanks.join(" and ")}. ` : ""}The December slow-moving total is the carrying value of all flagged SKUs in this modeled core snapshot, not estimated cash proceeds. Verify item aging, net realizable value and service impact before any markdown or disposal.`
      ],
      [
        "Supplier funding",
        "VND 0.931bn modeled overdue AP (15%)",
        "DPO is 30 days, but the fixed 15% assumption cannot clear the 20% escalation threshold. Verify supplier invoice due dates and cleared payments before deciding whether to escalate or change payment timing."
      ],
      [
        "Stress outcome",
        "December headroom −VND 0.740bn",
        `December 2026 Downside ending cash is VND 0.460bn against that month's modeled floor of VND 1.2bn; the first modeled breach occurs in October 2026. ${downsideCashDriverReadout()} Do not assume the modeled revolver is a real approved facility.`
      ]
    ],
    "actions": [
      [
        "AR Lead",
        "Use modeled buckets to flag balances for review. Set weekly recovery plans only for verified overdue invoices.",
        "DSO ≤43 days; review unresolved customer promises and credit limits."
      ],
      [
        "Supply-chain Finance",
        "Reconcile slow-stock values and develop SKU-specific reduction plans.",
        "Maintain service level ≥95%; monitor DIO proxy and stock aging."
      ],
      [
        "Treasury / CFO",
        "Start contingency review before the minimum-cash breach.",
        "Compare cash with the modeled floor for the same scenario and month. Escalate negative headroom; confirm facility terms before assuming funding."
      ]
    ],
    "note": "This 12-SKU cash snapshot and FY2026 stress model differ from the 36-SKU costing exercise and the separate VND 8.0bn long-range planning guardrail."
  },
  "forecast": {
    "headline": "Use Base as the planning anchor, and make scenario upgrades conditional on margin and liquidity.",
    "verdict": "The historical test supports a simple seasonal baseline on simulated history. Keep the live forecast claim and the long-range cash trajectory open until the required source snapshots and opening-state reconciliation exist.",
    "findings": [
      [
        "Scenario economics",
        "Downside EBITDA proxy declines ~72.9% vs Base",
        "FY2025 Downside net revenue is 6.8% below Base. Lower gross profit (about VND 8.28bn) and higher implied OPEX (about VND 1.12bn) together reduce EBITDA proxy by VND 9.402bn. This is a combined scenario gap, not a single-driver revenue effect."
      ],
      [
        "Cash conversion proxy",
        "Base 54 days · Upside 48 days · Downside 68 days CCC",
        "The FY2025 Downside pairs lower earnings with a cash cycle 14 days longer than Base. CCC is a days proxy, not a measured VND cash movement. Verify commercial execution, collections and inventory before moving to Upside."
      ],
      [
        "Historical forecast method",
        "65 origin-target pairs · 1.16–1.18% WAPE",
        "The seasonal-naive 12-month model outperforms the trend and 50/50 ensemble challengers at 1-, 3- and 6-month horizons on simulated history. This justifies using it as the model benchmark, not a claim of real-company forecasting accuracy."
      ],
      [
        "Three-year operating plan",
        "Base annual revenue and OPEX growth assumptions",
        "Read the Base rates in the annual driver table rather than the decision triggers. The driver-based plan combines revenue, margin, expense and working-capital assumptions. Compare the Base and Downside implied CCC in the annual driver table to review working-capital risk. These are modeled days, not observed outcomes or a cash balance."
      ],
      [
        "Cash outlook limitation",
        "VND 8.0bn long-range planning guardrail",
        "The long-range cash path is withheld until opening cash and debt are reconciled. The guardrail is an assumption for scenario management, not a guaranteed minimum balance or an approved credit facility."
      ]
    ],
    "actions": [
      [
        "FP&A Lead",
        "Maintain versioned budget, latest estimate and forecast vintages.",
        "Freeze and timestamp forecasts before close; compare against post-close actuals only."
      ],
      [
        "Business Finance",
        "Review the seven operating drivers; promote Upside only after performance clears agreed gates.",
        "Monthly review with a quarterly scenario refresh."
      ],
      [
        "Treasury / Finance Control",
        "Reconcile opening cash and debt before publishing a three-year cash path.",
        "Keep long-range liquidity output withheld until the bridge passes."
      ]
    ],
    "note": "The rolling-origin result is from simulated historical operating data. Live forecast accuracy remains unvalidated; the three-year plan is an operating plan, not a valuation."
  },
  "controls": {
    "headline": "The controlled analytical release is usable for portfolio review, with two material open items.",
    "verdict": "Use the model and validation results within their stated analytical scopes. Passing controls demonstrates reproducibility and internal consistency, not production deployment or real-company performance.",
    "findings": [
      [
        "Control status",
        "55/55 core QA · 52/52 release-file checks · 18/18 scope checks",
        "The reported release controls cover invoice identity, financial linkages, revenue dimensional ties, balance conventions and separation of historical actuals from scenarios. Preserve the source and review trail when changing presentation."
      ],
      [
        "Scope separation",
        "Core P&L, customer, costing, resource and stress layers",
        "The standalone customer and costing rehearsals have different grains and financial universes. Combining them would create misleading totals even if individual calculations are correct."
      ],
      [
        "Open financial reconciliation",
        "+VND 496.1m OPEX planning-to-core bridge",
        "This difference is explicitly recorded as an internal exception. Close it only when the accounts, periods and mapping rules reconcile and the resulting adjustment is reviewable."
      ],
      [
        "Open external validation",
        "Live forecast accuracy not established",
        "A passed historical simulation is not a substitute for a genuine approved pre-close forecast and subsequent actuals. Obtain those records, version and timestamp them, then run the actual comparison."
      ],
      [
        "Claim discipline",
        "No realized savings or production SAP claims",
        "Outputs are appropriate for showing finance analytics, modeling and controls. Realized business impact, statutory figures or production-system experience require separate real evidence."
      ]
    ],
    "actions": [
      [
        "Finance Control",
        "Complete the OPEX mapping and independently sign off the reconciliation.",
        "Resolve the open difference; retain the before/after calculation and review record."
      ],
      [
        "FP&A Lead",
        "Capture approved forecast snapshots and matching close actuals.",
        "No live accuracy statement until the data and validation gate pass."
      ],
      [
        "Project Maintainer",
        "Run source, link, UI and release tests on every published revision.",
        "Record the deployed commit and preserve model/data provenance."
      ]
    ],
    "note": "The QA counts describe the documented model release. They are not an audit opinion or a certification of a production finance system."
  },
  "dashboard": {
    "headline": "Prioritize cash recovery, contribution quality and cost control in the next management cycle.",
    "verdict": "The integrated scorecard supports the Base operating position, but the modeled downside and open reconciliation identify where management should spend its attention first.",
    "findings": [
      [
        "Operating anchor",
        "VND 82.51bn Base revenue · 15.63% EBITDA proxy margin",
        "Base meets the modeled 15% margin guardrail and 54-day CCC is within the 58-day limit. Maintain the decision gates rather than treating the dashboard as a blanket approval."
      ],
      [
        "Commercial priorities",
        `${dashboardChannelHurdleReadout
          ? `${dashboardChannelHurdleReadout.below} of ${dashboardChannelHurdleReadout.count} channels below their CM hurdles`
          : 'Channel margin screens unavailable'} · ${promotionCaseSummary
          ? `${promotionCaseSummary.rejected} of ${promotionCaseSummary.count} promotions rejected`
          : 'promotion case outcomes unavailable'}`,
        "Review channel and promotion economics before allocating spend. The modeled contribution change above comes from reallocating the fixed budget, not extra spending. Test the proposal before approval."
      ],
      [
        "Working capital",
        dashboardWorkingCapitalClose
          ? `VND ${dashboardWorkingCapitalClose.operatingWcBn.toFixed(3)}bn operating WC · VND ${dashboardWorkingCapitalClose.ar61Bn.toFixed(3)}bn modeled AR 61+`
          : "December operating WC and modeled AR 61+ unavailable",
        "The modeled 61+ allocation flags balances for review; it is not confirmed overdue AR. The separate FY2026 Downside rehearsal turns headroom negative in October, supporting early contingency planning."
      ],
      [
        "Costs and investment",
        `${dashboardCostVarianceLabel} · +VND 496.1m open OPEX bridge`,
        `${dashboardMaterialShareLabel} This is not measured supplier inflation. Check supplier quotes and matching purchase orders, quantities and product mix before assigning a price cause. Reconcile the separate resource-planning OPEX bridge through cost-center and account mapping.`
      ],
      [
        "Planning and controls",
        "FY2026–FY2028 plan; long-range cash withheld",
        `${dashboardPlanReadout} The live forecast accuracy and opening-cash limitations remain open; do not infer a liquidity guarantee from the earnings bars.`
      ]
    ],
    "actions": [
      [
        "AR / Supply Chain",
        "Verify invoice due dates and cleared receipts, then follow up on confirmed overdue balances. Review slow-stock actions separately.",
        "Weekly cash call / S&OP; DSO and service-level guardrails."
      ],
      [
        "Commercial Finance",
        "Review the fixed-budget proposal. In the published baseline, hold the proposed VND 100m Modern Trade increase until promotion ROI and channel CM both meet the 25% hurdle. Exclude negative-contribution cases.",
        "Monthly close; CM and ROI at least 25%."
      ],
      [
        "FP&A / Finance Control",
        "Resolve the open OPEX bridge; update scenarios and capture approved forecast vintages.",
        "Before next close; review the Base margin / CCC decision gates."
      ]
    ],
    "note": "The dashboard integrates the project's documented signals but does not add together the standalone analytical universes."
  },
  "excel": {
    "headline": "Use the flagship model as the starting point, then audit the specialist workbooks.",
    "verdict": "The library is structured to let a reviewer trace financial inputs, calculations, reporting and control outputs across six workbooks without treating every standalone model as a single consolidated ledger.",
    "findings": [
      [
        "Workbook coverage",
        "6 workbooks · 99 sheets · 55 charts",
        "The flagship model covers integrated planning and performance. The five specialist workbooks provide focused reviews of MBR, commercial profitability, working capital, costing and forecasting."
      ],
      [
        "Review sequence",
        "From source inputs to controlled management outputs",
        "Start with Actual / Budget / Forecast, management P&L and scenario outputs. Use the MBR workbook to understand how variance commentary becomes a decision, then open the relevant specialist workbook to review its drivers."
      ],
      [
        "Excel techniques",
        "Formula-driven modeling, variance bridges and reconciliation",
        "Inspect cross-sheet links, formulas, assumptions, input validation and check rows. Confirm that the workbook's reporting outputs reconcile within the defined scope before treating a chart as a financial conclusion."
      ],
      [
        "Use the right model",
        "Commercial, cash, costing and forecast are distinct analyses",
        "Commercial decisions require incremental contribution and ROI; cash decisions require AR/AP/inventory and stress outputs; costing requires a standard-to-actual bridge; forecast review requires versioning and backtest assumptions."
      ],
      [
        "File integrity",
        "Preview is not the original workbook",
        "The embedded Google Sheets preview is intended for navigation and visual inspection. Download the source .xlsx for the definitive formula and formatting review; conversion may alter workbook behavior."
      ]
    ],
    "actions": [
      [
        "Reviewer",
        "Open the flagship and compare the P&L, working-capital and scenario summaries.",
        "Check input assumptions, formula-driven outputs and check sheets."
      ],
      [
        "Finance Analyst",
        "Select the specialist workbook for the decision under review.",
        "Confirm the data scope, calculation basis and relevant guardrails."
      ],
      [
        "Model Maintainer",
        "Use the original .xlsx for controlled changes and validate reconciliations before publishing.",
        "Retain version history and distinguish source models from previews."
      ]
    ],
    "note": "Workbook counts are those listed in the website library. The public preview is not a substitute for inspecting the original Excel files."
  }
} as const;

export default function ManagementConclusion({ report }: { report: keyof typeof reports }) {
  const data = reports[report];
  return <section className="finance-conclusion" data-conclusion={report} aria-label="Detailed conclusions">
    <div className="fincon-heading"><div><span>MANAGEMENT ASSESSMENT</span><h2>Detailed conclusions</h2></div><div className="fincon-heading-icon"><CheckCircle2 size={22} aria-hidden="true"/></div></div>
    <div className="fincon-verdict"><div className="fincon-verdict-label"><ArrowUpRight size={18} aria-hidden="true"/> RECOMMENDATION</div><h3>{data.headline}</h3><p>{data.verdict}</p></div>
    <h3 className="fincon-subheading">Key findings &amp; business implications</h3>
    <div className="fincon-grid">{data.findings.map(([label,metric,explanation], i) => <article className="fincon-card" key={label}><div className="fincon-card-label"><span>{String(i+1).padStart(2,'0')}</span><h4>{label}</h4></div><strong className="fincon-metric">{metric}</strong><p>{explanation}</p></article>)}</div>
    <h3 className="fincon-subheading">Recommended actions &amp; review criteria</h3>
    <div className="fincon-actions">{data.actions.map(([owner,action,guardrail],i) => <article className="fincon-action" key={owner}><span className="fincon-rank">{i+1}</span><div><small>PROPOSED OWNER</small><b>{owner}</b></div><div><small>ACTION</small><p>{action}</p></div><div><small>REVIEW / TRIGGER</small><p>{guardrail}</p></div></article>)}</div>
    <p className="fincon-note"><AlertCircle size={16} aria-hidden="true"/><span><b>Interpretation:</b> {data.note}</span></p>
  </section>;
}
