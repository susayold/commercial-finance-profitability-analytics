#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
const root = process.cwd();
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const d = read('site/data/generated/page10-dashboard.json');
const snapshot = read('data/governance/recruiter_metric_snapshot.json');
const p3 = read('site/data/generated/page3-commercial.json');
const p5 = read('site/data/generated/page5-costing.json');
const p6 = read('site/data/generated/page6-resources.json');
const p7 = read('site/data/generated/page7-cash-wc.json');
const p8 = read('site/data/generated/page8-forecast.json');
const p9 = read('site/data/generated/page9-evidence.json');
const qa = read('reports/RECRUITER_SITE_LINK_QA_FINAL.json');
const fail = (m) => { console.error(`FAIL: ${m}`); process.exit(1); };
const eq = (a, b, label) => { if (Math.abs(Number(a) - Number(b)) > 1e-4) fail(`${label}: ${a} != ${b}`); };
const base = snapshot.scenarios.BASE;
eq(d.base.revenue, base.REV_NET.value, 'P10-01 revenue');
eq(d.base.ebitdaProxy, base.EBITDA_PROXY.value, 'P10-01 EBITDA');
eq(d.base.ccc, base.CCC.value, 'P10-01 CCC');
for (const name of ['Downside', 'Base', 'Upside']) {
  const expected = snapshot.scenarios[name.toUpperCase()];
  const actual = d.scenarios.find((x) => x.name === name);
  if (!actual) fail(`missing ${name} scenario`);
  eq(actual.revenue, expected.REV_NET.value, `scenario ${name} revenue`);
  eq(actual.ebitda, expected.EBITDA_PROXY.value, `scenario ${name} EBITDA`);
}
eq(d.commercial.cases, p3.promotions.length, 'P10-04 commercial cases');
const promotionSpend = p3.promotions.reduce((sum, row) => sum + row.spend, 0);
const promotionContribution = p3.promotions.reduce((sum, row) => sum + row.incrementalContribution, 0);
const portfolioRoi = Math.round(promotionContribution / promotionSpend * 100000) / 1000;
if (!Number.isFinite(d.commercial.portfolioRoi) || !Number.isFinite(portfolioRoi) || promotionSpend <= 0) fail('P10-COM-08 portfolio ROI requires positive promotion spend');
eq(d.commercial.portfolioRoi, portfolioRoi, 'P10-COM-08 spend-weighted promotion ROI');
const dashboardView = fs.readFileSync(path.join(root, 'site/app/dashboard-page10.tsx'), 'utf8');
if (!dashboardView.includes('Spend-weighted portfolio ROI') || !dashboardView.includes('Modeled budget Δ contribution') || dashboardView.includes('Average ROI clears')) fail('P10-COM-09 distinguish promotion ROI from a simple average and the budget model');
eq(d.commercial.approve, p3.promotions.filter((x) => x.decision.startsWith('APPROVE')).length, 'P10-COM-02 approve');
eq(d.commercial.reject, p3.promotions.filter((x) => x.decision === 'REJECT').length, 'P10-COM-03 reject');
eq(d.commercial.negativeContributionCases, p3.promotions.filter((x) => x.incrementalContribution < 0).length, 'P10-COM-04 negative contribution cases');
eq(d.commercial.positivePromotionsBelowRoiHurdle, p3.promotions.filter((x) => x.incrementalContribution > 0 && x.roi > 0 && x.roi < p3.canonical.hurdle).length, 'P10-COM-05 positive promotions below ROI hurdle');
if (!Array.isArray(p3.channels) || p3.channels.length === 0) fail('P10-COM-06 channel CM count requires a nonempty Page 3 channel ledger');
for (const row of p3.channels) {
  if (!Number.isFinite(row?.cm) || !Number.isFinite(row?.hurdle)) fail(`P10-COM-06 channel ${row?.channelKey ?? '?'}: expected finite numeric CM and own hurdle from Page 3`);
}
const channelsBelowOwnHurdle = p3.channels.filter(({ cm, hurdle }) => cm < hurdle).length;
if (d.commercial.channelsBelowCmHurdle !== channelsBelowOwnHurdle) fail(`P10-COM-06 channels below their CM hurdles: ${d.commercial.channelsBelowCmHurdle} != ${channelsBelowOwnHurdle}`);
if (d.commercial.positivePromotionsBelowRoiHurdle !== 1 || !p3.promotions.some((x) => x.event === 'E07' && x.incrementalContribution > 0 && x.roi < p3.canonical.hurdle)) fail('P10-COM-07 E07 must be the positive ROI-below-hurdle case');
eq(d.commercial.budget, p3.canonical.budgetEnvelope, 'P10-04 commercial budget');
// Compare signed whole minor units; do not coerce nulls or tolerate whole-million rounding.
function budgetCents(value, centsPerUnit, fromPage3, label) {
  if (!Number.isFinite(value)) fail(`P10-04 ${label}: expected a finite numeric amount`);
  const cents = Math.round(value * centsPerUnit);
  const ownerProjection = fromPage3 ? (cents / 100) / 1_000_000_000 : NaN;
  if (!Number.isSafeInteger(cents) || (value !== cents / centsPerUnit && value !== ownerProjection))
    fail(`P10-04 ${label}: unsupported cent-VND precision`);
  return BigInt(cents);
}
if (!Array.isArray(p3.budget) || !p3.budget.length) fail('P10-04 requires a nonempty Page 3 budget proposal');
const expectedBudgetCents = p3.budget.reduce((sum, row) =>
  sum + budgetCents(row?.incrementalContribution, 100_000_000_000, true, 'Page 3 budget row'), 0n);
const reportedBudgetCents = budgetCents(d.commercial.incrementalContribution, 100_000_000, false, 'Page 10 budget effect');
if (reportedBudgetCents !== expectedBudgetCents) fail(`P10-04 budget contribution differs from Page 3: ${reportedBudgetCents} vs ${expectedBudgetCents} cent-VND`);
eq(d.cash.operatingWc, p7.operatingWcBn, 'P10-05 cash operating WC');
eq(d.cash.ar61Plus, p7.ar61PlusBn, 'P10-05 AR 61+');
eq(d.cash.slowInventory, p7.slowInventoryBn, 'P10-05 slow inventory');
// Dec-2025 core WC: Page 7 holds positive asset/payable amounts; payables offset WC.
const ownerWc = [p7.arBn, p7.inventoryBn, p7.apBn, p7.operatingWcBn];
if (!ownerWc.every(Number.isFinite)) fail('P10-05B Page 7 working-capital amounts must be finite numbers');
const expectedWcBridge = [['AR', ownerWc[0]], ['Inventory', ownerWc[1]], ['AP', -ownerWc[2]]];
const waterfall = d.cash.waterfall;
if (!Array.isArray(waterfall) || waterfall.length !== expectedWcBridge.length) fail('P10-05B working-capital bridge needs exactly AR, Inventory and AP');
for (const [i, [label, value]] of expectedWcBridge.entries()) {
  if (waterfall[i]?.label !== label || !Number.isFinite(waterfall[i]?.value) || waterfall[i].value !== value) {
    fail(`P10-05B working-capital bridge ${label}: expected signed ${value} VND bn in position ${i + 1}`);
  }
}
const signedWc = waterfall.reduce((sum, leg) => sum + leg.value, 0);
// Each of three legs and the printed total can independently round by half 0.001bn.
if (d.cash.operatingWc !== ownerWc[3] || Math.abs(signedWc - ownerWc[3]) > 0.002 + 1e-12) {
  fail('P10-05B operating working capital does not reconcile to the signed bridge at 0.001bn precision');
}
// Page 10 publishes one decimal from the nested Page 5 FY2025 costing owner.
// Explicit finiteness prevents NaN comparisons from silently passing.
function checkCostingTenth(reported, ownerValue, divisor, label) {
  if (!Number.isFinite(reported) || !Number.isFinite(ownerValue)) {
    fail(`P10-06 ${label}: expected finite Dashboard and FY2025 Page 5 values`);
  }
  const expected = ownerValue / divisor;
  // Permit either nearest tenth at an exact midpoint; floating source projections can land just either side.
  const tolerance = 0.05 + Number.EPSILON * Math.max(1, Math.abs(expected)) * 4;
  if (reported !== Number(reported.toFixed(1)) || Math.abs(reported - expected) > tolerance) {
    fail(`P10-06 ${label}: Dashboard ${reported} does not match Page 5 ${expected} at one decimal`);
  }
}
checkCostingTenth(d.costResource?.costVariance, p5.fy2025?.totalVarianceVnd, 1_000_000, 'cost variance (VND m)');
checkCostingTenth(d.costResource?.materialShare, p5.fy2025?.materialSharePct, 1, 'material share (%)');
eq(d.costResource.opexBridge, p6.opexBridgeM, 'P10-07 OPEX bridge');
if (d.costResource.focusCapexProject?.id !== p6.focusCapexProject?.id || d.costResource.focusCapexProject.id !== 'P-006') fail('P10-CAPEX-01 focus project ID');
eq(d.costResource.focusCapexProject.budgetBn, p6.focusCapexProject.budgetBn, 'P10-CAPEX-02 project budget');
eq(d.costResource.focusCapexProject.paybackMonths, p6.focusCapexProject.paybackMonths, 'P10-CAPEX-03 project payback');
eq(d.costResource.capexPortfolio.envelopeBn, p6.capexPortfolio.envelopeBn, 'P10-CAPEX-04 portfolio envelope');
if (Math.abs(d.costResource.focusCapexProject.budgetBn - d.costResource.capexPortfolio.envelopeBn) < 1e-4) fail('P10-CAPEX-05 project budget must differ from portfolio envelope');
const expectedPlan = p8.longRangeOutlook.filter((x) => x.scenario === 'BASE');
if (JSON.stringify(d.plan.map((x) => [x.year, x.revenue, x.ebitda])) !== JSON.stringify(expectedPlan.map((x) => [x.year, x.revenue, x.ebitda]))) fail('P10-08 plan parity');
// Same-unit bars on a common baseline must use one linear scale, not per-series multipliers.
const planView = dashboardView.match(/<section\b[^>]*\bclassName="[^"]*\bp10-plan\b[^"]*"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
const sharedPlanScaler = dashboardView.match(/\bconst\s+(\w+)\s*=\s*\((\w+)\s*:\s*number\)\s*=>\s*Math\.abs\(\s*\2\s*\)\s*\/\s*planMaxBn\s*\*\s*[1-9]\d*\s*;/)?.[1];
const planBarInputs = [...planView.matchAll(/\bheight\s*:\s*`\$\{([^}]+)\}px`/g)].map(([, expr]) => expr.replace(/\s/g, ''));
const shiftInputs = [...planView.matchAll(/\btransform:\s*planBarShift\(([^)]+)\)/g)].map(([, input]) => input.trim());
if (!sharedPlanScaler || !dashboardView.includes('...planValues.map(Math.abs)') ||
    !planView.includes('VND bn on a shared scale') ||
    !planView.includes('marginBottom: negativePlanDepth + 18') ||
    JSON.stringify(shiftInputs) !== JSON.stringify(['x.revenue', 'x.ebitda']) ||
    JSON.stringify(planBarInputs) !== JSON.stringify([`${sharedPlanScaler}(x.revenue)`, `${sharedPlanScaler}(x.ebitda)`]))
  fail('P10-08B FY2026–FY2028 revenue and EBITDA bars must share one signed VND bn scale and zero baseline');
if (d.plan.some((x) => x.cash !== null) || d.planStatus.status !== 'WITHHELD_PENDING_OPENING_STATE_RECONCILIATION') fail('P10-09/P10-10 long-range cash must be withheld');
for (const key of ['base','performanceTrend','commercial','profitability','costing','resources','cash','plan','forecastBacktest','controls','actions','linkQA']) if (!d.sources?.[key]) fail(`P10-11 source map missing ${key}`);
const ids = ['REC-04','REC-05','REC-01','REC-06','REC-11'];
if (JSON.stringify(d.actions.map((x) => x.id)) !== JSON.stringify(ids)) fail('P10-12 action IDs/order mismatch');
const csv = fs.readFileSync(path.join(root, 'data/management_recommendation_register_2026-08-30.csv'), 'utf8');
for (const action of d.actions) {
  const line = csv.split(/\r?\n/).find((x) => x.startsWith(`${action.id},`));
  if (!line || !line.includes(`,${action.decision},`) || !line.includes(`,${action.owner},`) || !line.includes(`,${action.guardrail},`)) fail(`P10-13 action wording mismatch ${action.id}`);
}
if (qa?.overall_status !== 'PASS' || d.controls.find((x) => x.label === 'Links')?.status !== 'PASS') fail('P10-14/P10-15 recorded link QA input must PASS');
const webQa = read('site/data/generated/recruiter-link-qa.json');
if (JSON.stringify(webQa) !== JSON.stringify(qa)) fail('P10-15 browser link snapshot differs from the recorded report');
const linkCardBody = dashboardView.match(/^function recordedDashboardLinks\(qa: Record<string, unknown> \| null\)\s*(\{[\s\S]*?^\})/m)?.[1];
if (!linkCardBody || !dashboardView.includes("import linkQa from '../data/generated/recruiter-link-qa.json'") ||
    !dashboardView.includes("control.label === 'Links' ? recordedDashboardLinks(linkQa)") || !dashboardView.includes('{x.detail && <small>{x.detail}</small>}'))
  fail('P10-15B render dated link QA snapshot, not a current link verification badge');
const classifyLinks = runInNewContext('(qa) => ' + linkCardBody, {}, { timeout: 500 });
const card = classifyLinks(webQa);
if (card.status !== 'HISTORICAL' || card.value !== 'PASS' || !card.detail.includes(webQa.generated_on.slice(0, 10)) ||
    !card.detail.includes(webQa.source_sha.slice(0, 8)) || !card.detail.includes('Current links not verified.'))
  fail('P10-15B recorded link provenance/date/revision missing');
for (const malformed of [null, { overall_status: 'PASS' }, { ...webQa, generated_on: '2026-09-31T00:00:00.000Z' }, { ...webQa, source_sha: 'deadbeef' }]) {
  const unknown = classifyLinks(malformed);
  if (unknown.status !== 'UNVERIFIED' || unknown.value !== 'UNKNOWN') fail('P10-15B PASS without date and revision must not be shown as verified');
}
if (classifyLinks({ ...webQa, overall_status: 'FAIL' }).value !== 'FAIL') fail('P10-15B recorded FAIL must not be presented as PASS');
if (d.cashRoute !== '#cash') fail('P10-16 cashRoute');
if (p9.gateA !== 'OPEN' || d.controls.find((x) => x.label === 'Live Gate A')?.status !== 'OPEN') fail('P10-17 live Gate A must remain OPEN');
if (d.forecastBacktest?.status !== 'PASS' || d.forecastBacktest?.evidenceClass !== 'SIMULATED_HISTORICAL_BACKTEST' || d.forecastBacktest?.liveAccuracyClaimAllowed !== false) fail('P10-18 historical OOS evidence boundary');
if (d.controls.find((x) => x.label === 'Historical OOS')?.status !== 'PASS') fail('P10-19 historical OOS control must PASS');
console.log('PASS: Page 10 synthesis contract (22 checks)');
