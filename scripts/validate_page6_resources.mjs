#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { functions, opexPerAvgHeadM } from '../site/lib/page6-resource-intensity.mjs';
const root = process.cwd();
const d = JSON.parse(fs.readFileSync(path.join(root, 'site/data/generated/page6-resources.json'), 'utf8'));
const fail = (m) => { console.error(`FAIL: ${m}`); process.exit(1); };
const eq = (a, b, label, tolerance = 1e-4) => { if (Math.abs(Number(a) - Number(b)) > tolerance) fail(`${label}: ${a} != ${b}`); };
const p = d.capexPortfolio;
const f = d.focusCapexProject;
if (!p || !f) fail('CAPEX portfolio/focus project layers are required');
eq(p.envelopeBn, 6.55, 'P6-CAPEX-01 portfolio envelope');
eq(p.projectCount, 6, 'P6-CAPEX-02 project count');
if (f.id !== 'P-006') fail(`P6-CAPEX-03 focus project: ${f.id}`);
eq(f.budgetBn, 1.3, 'P6-CAPEX-04 P-006 budget');
if (f.status !== 'PENDING / REVIEW') fail(`P6-CAPEX-05 P-006 status: ${f.status}`);
eq(f.paybackMonths, 22, 'P6-CAPEX-06 P-006 payback');
if (d.projects?.length !== 6 || new Set(d.projects.map((x) => x.id)).size !== d.projects.length) fail('P6-CAPEX-07 monthly duplication in project list');
eq(p.actualBn, 3.8475, 'P6-CAPEX-08 portfolio actual');
eq(p.utilizationPct, 58.74, 'P6-CAPEX-09 portfolio utilization', 0.01);
// The Focus card is the FY2025 close view, not first-seen pipeline metadata.
const capexSource = 'data/finance_model/final_v1/fact_capex.csv';
if (d.sourceFile !== capexSource) fail('P6-CAPEX-CLOSE: expected the governed six-project source');
const [header, ...fact] = fs.readFileSync(path.join(root, capexSource), 'utf8').trim().split(/\r?\n/).map(line => line.split(','));
const columns = ['Period', 'CompanyKey', 'ProjectKey', 'ApprovalStatus', 'Decision', 'BudgetCAPEXVND', 'ExpectedAnnualContributionVND', 'PaybackMonths', 'EvidenceClass', 'SourceSystem'];
if (columns.some(key => header.filter(name => name === key).length !== 1)) fail('P6-CAPEX-CLOSE: missing or duplicate source field');
const col = (row, name) => row[header.indexOf(name)];
const focusRows = fact.filter(row => col(row, 'Period') === '2025-12' && col(row, 'CompanyKey') === 'VN' && col(row, 'ProjectKey') === 'P-006');
if (focusRows.length !== 1 || focusRows[0].length !== header.length) fail('P6-CAPEX-CLOSE: expected one well-formed Dec-2025/VN/P-006 row');
const closing = focusRows[0];
const positive = name => {
  const raw = col(closing, name);
  if (!/^\d+(?:\.\d+)?$/.test(raw ?? '') || !Number.isFinite(Number(raw)) || Number(raw) <= 0) fail(`P6-CAPEX-CLOSE: missing or invalid ${name}`);
  return Number(raw);
};
const modeledPayback = positive('PaybackMonths');
const budget = positive('BudgetCAPEXVND');
const benefit = positive('ExpectedAnnualContributionVND');
// Reperform the planning ratio; this does not establish realized payback or cash ROI.
if (Math.abs(modeledPayback - 12 * budget / benefit) > 0.05) fail('P6-CAPEX-CLOSE: modeled payback does not match budget / expected annual contribution');
const approval = col(closing, 'ApprovalStatus');
const releaseDecision = col(closing, 'Decision').toUpperCase();
const project = d.projects.find(row => row.id === 'P-006');
if (!project || f.status !== `${approval} / ${releaseDecision}` || f.paybackMonths !== modeledPayback ||
    project.status !== approval || project.paybackMonths !== modeledPayback || f.budgetBn !== Number((budget / 1e9).toFixed(3))) {
  fail(`P6-CAPEX-CLOSE: published P-006 differs from Dec-2025 source (${approval} / ${releaseDecision}, ${modeledPayback} months)`);
}
console.log('PASS: Page 6 CAPEX contract (9 checks)');
console.log('PASS: Page 6 P-006 Dec-2025 source-to-decision check');
// The rank is a comparison of six FY2025 planning assumptions, not realized ROI.
const decProjects = fact.filter(row => col(row, 'Period') === '2025-12' && col(row, 'CompanyKey') === 'VN');
const byProject = new Map(decProjects.map(row => [col(row, 'ProjectKey'), row]));
if (decProjects.length !== d.projects.length || byProject.size !== decProjects.length ||
    decProjects.some(row => row.length !== header.length || !col(row, 'ProjectKey'))) {
  fail('P6-CAPEX-RANK: expected one complete FY2025 close row per project');
}
for (const item of d.projects) {
  const sourceRow = byProject.get(item.id);
  if (!sourceRow) fail('P6-CAPEX-RANK: missing Dec-2025 source for ' + item.id);
  const closingStatus = col(sourceRow, 'ApprovalStatus');
  const closingDecision = col(sourceRow, 'Decision');
  if (col(sourceRow, 'EvidenceClass') !== 'SIMULATED' || col(sourceRow, 'SourceSystem') !== 'synthetic_capex' ||
      !['APPROVED', 'PENDING'].includes(closingStatus) || !['Proceed', 'Review'].includes(closingDecision) ||
      (closingDecision === 'Proceed' && closingStatus !== 'APPROVED') || item.status !== closingStatus) {
    fail('P6-CAPEX-APPROVAL: ' + item.id + ' requires its verified December approval and decision');
  }
  const read = name => {
    const text = col(sourceRow, name);
    const value = Number(text);
    return /^\d+(?:\.\d+)?$/.test(text ?? '') && Number.isFinite(value) && value > 0 ? value : null;
  };
  const months = read('PaybackMonths');
  const envelope = read('BudgetCAPEXVND');
  const contribution = read('ExpectedAnnualContributionVND');
  if (!Number.isSafeInteger(months) || !envelope || !contribution ||
      Math.abs(months - 12 * envelope / contribution) > 0.05 || item.paybackMonths !== months) {
    fail('P6-CAPEX-RANK: '+item.id+' published payback does not match its FY2025 close assumption and contribution proxy');
  }
}
const approvalCount = status => decProjects.filter(row => col(row, 'ApprovalStatus') === status).length;
if (p.approvedCount !== approvalCount('APPROVED') || p.pendingCount !== approvalCount('PENDING')) {
  fail('P6-CAPEX-APPROVAL: portfolio counts must use December project approval');
}
console.log('PASS: Page 6 approval status and counts tie to six governed December decision rows');
// Tie each displayed FY2025 deployment independently, not only the portfolio sum.
const deploymentMonths = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
const projectIds = Array.from({ length: 6 }, (_, i) => `P-${String(i + 1).padStart(3, '0')}`);
const pendingDeployment = new Set(deploymentMonths.flatMap(month => projectIds.map(id => `${month}/${id}`)));
const deployed = new Map(projectIds.map(id => [id, { envelope: 0, actual: 0 }]));
if (header.filter(name => name === 'ActualCAPEXVND').length !== 1) fail('P6-CAPEX-DEPLOYMENT: missing or duplicate ActualCAPEXVND');
for (const row of fact) {
  const month = col(row, 'Period'), id = col(row, 'ProjectKey');
  if (!month?.startsWith('2025-') || col(row, 'CompanyKey') !== 'VN') continue;
  if (row.length !== header.length || !pendingDeployment.delete(`${month}/${id}`)) {
    fail(`P6-CAPEX-DEPLOYMENT: unexpected, duplicate or malformed row ${month}/${id}`);
  }
  const amounts = ['BudgetCAPEXVND', 'ActualCAPEXVND'].map(key => {
    const raw = col(row, key);
    return /^-?\d+(?:\.\d{1,2})?$/.test(raw ?? '') ? Number(raw) : NaN;
  });
  if (!amounts.every(Number.isFinite) || amounts[0] <= 0) fail(`P6-CAPEX-DEPLOYMENT: invalid amount at ${month}/${id}`);
  const totals = deployed.get(id);
  totals.envelope = Math.max(totals.envelope, amounts[0]);
  totals.actual += amounts[1];
}
if (pendingDeployment.size) fail(`P6-CAPEX-DEPLOYMENT: missing FY2025 rows ${[...pendingDeployment].join(', ')}`);
for (const [id, totals] of deployed) {
  const packet = d.projects.find(row => row.id === id);
  for (const [field, expected] of [['budgetBn', totals.envelope], ['actualBn', totals.actual]]) {
    if (!packet || !Number.isFinite(packet[field]) || Math.abs(packet[field] * 1e9 - expected) > 0.01) {
      fail(`P6-CAPEX-DEPLOYMENT: ${id} published ${field} does not match FY2025/VN source`);
    }
  }
}
console.log('PASS: Page 6 project envelopes and deployment tie to 72 FY2025/VN rows');

const reportSource = fs.readFileSync(path.join(root, 'site/app/resources-page6.tsx'), 'utf8');
const paybackView = reportSource.split('title="CAPEX Payback & Decision Gates"')[1]?.split('</S>')[0] ?? '';
if (!/import\s+page6Resources\s+from\s+['"]\.\.\/data\/generated\/page6-resources\.json['"]/.test(reportSource) ||
    !/page6Resources\.projects\.map\(row\s*=>\s*\[row\.id,\s*row\.paybackMonths\]\)/.test(reportSource) ||
    !/payback:\s*verifiedPayback\(row\.id\)/.test(reportSource) ||
    !/rankedPayback\.map\(r=>/.test(paybackView) || !/\bfocusPayback\b/.test(paybackView) ||
    !/Assumed payback months/.test(paybackView) || !/not an independent benefit estimate or measured cash return/.test(paybackView)) {
  fail('P6-CAPEX-RANK: website must use packet-backed durations and distinguish assumed from measured returns');
}
console.log('PASS: Page 6 published rank ties to six governed FY2025 modeled payback inputs');

// The rendered function table and intensity cards are FY2025 resource-planning,
// not the core P&L. Compare the amounts and the shared denominator with the
// actual month-by-center planning tape before releasing those saved display rows.
const rosterPath = 'data/finance_model/final_v1/fact_opex_headcount.csv';
const [rosterHeader, ...rosterRows] = fs.readFileSync(path.join(root, rosterPath), 'utf8')
  .trim().split(/\r?\n/).map(line => line.split(','));
const rosterFields = ['Period', 'CompanyKey', 'CostCenterKey', 'Function', 'EvidenceClass', 'SourceSystem',
  'HeadcountOpen', 'Hires', 'Exits', 'HeadcountClose', 'AverageHeadcount',
  'PayrollVND', 'BenefitsVND', 'BonusVND', 'NonPayrollOPEXVND', 'OPEXActualVND'];
if (rosterFields.some(field => rosterHeader.filter(name => name === field).length !== 1)) fail('P6-OPEX: missing or duplicate planning field');
const at = Object.fromEntries(rosterFields.map(field => [field, rosterHeader.indexOf(field)]));
const names = new Map([['CC-OPS', 'Operations'], ['CC-SALES', 'Sales'], ['CC-MKT', 'Marketing'], ['CC-IT', 'Technology'], ['CC-FIN', 'Finance']]);
const pending = new Set(Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`)
  .flatMap(period => [...names.keys()].map(center => `${period}/${center}`)));
const totals = new Map([...names.keys()].map(center => [center, { actual: 0n, people: 0n, nonpay: 0n, headMonths: 0 }]));
const readCount = raw => /^\d+(?:\.\d+)?$/.test(raw ?? '') ? Number(raw) : NaN;
const readCents = raw => {
  const pieces = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw ?? '');
  return pieces ? BigInt(pieces[1] + pieces[2] + (pieces[3] ?? '').padEnd(2, '0')) : null;
};
for (const row of rosterRows) {
  const period = row[at.Period];
  if (!period?.startsWith('2025-')) continue;
  const center = row[at.CostCenterKey], key = `${period}/${center}`;
  if (row.length !== rosterHeader.length || row[at.CompanyKey] !== 'VN' || row[at.EvidenceClass] !== 'SIMULATED' ||
      row[at.SourceSystem] !== 'synthetic_planning' || !pending.delete(key) || row[at.Function] !== names.get(center)) {
    fail(`P6-OPEX: unexpected, duplicate or malformed planning row ${key}`);
  }
  const [open, hires, exits, close, average] =
    ['HeadcountOpen', 'Hires', 'Exits', 'HeadcountClose', 'AverageHeadcount'].map(field => readCount(row[at[field]]));
  // Monthly openings can reset in this synthetic fixture; only same-month personnel moves are counted.
  if (![open, hires, exits, close].every(Number.isSafeInteger) || open + hires - exits !== close || average !== (open + close) / 2) {
    fail(`P6-OPEX: invalid monthly headcount and average at ${key}`);
  }
  const [payroll, benefits, bonus, nonpay, actual] =
    ['PayrollVND', 'BenefitsVND', 'BonusVND', 'NonPayrollOPEXVND', 'OPEXActualVND'].map(field => readCents(row[at[field]]));
  if ([payroll, benefits, bonus, nonpay, actual].includes(null)) fail(`P6-OPEX: missing or invalid VND expense at ${key}`);
  const people = payroll + benefits + bonus;
  const residual = actual - people - nonpay;
  if (residual < -2n || residual > 2n) fail(`P6-OPEX: monthly components do not add to actual at ${key}`);
  const t = totals.get(center);
  t.actual += actual; t.people += people; t.nonpay += nonpay; t.headMonths += average;
}
if (pending.size) fail(`P6-OPEX: missing planning rows ${[...pending].join(', ')}`);
const annual = [...totals.values()].reduce((sum, row) => sum + row.actual, 0n);
if (annual <= 0n || functions.length !== names.size) fail('P6-OPEX: finite annual share requires the five function display rows and positive total');
const bn = cents => Number(cents) / 1e11;
const toNumber = (n, digits) => Number(n.toFixed(digits));
const mismatches = [];
for (const [center, name] of names) {
  const display = functions.filter(row => row.name === name);
  if (display.length !== 1) fail(`P6-OPEX: missing or duplicate displayed function ${center}/${name}`);
  const t = totals.get(center);
  const source = { actual: bn(t.actual), avg: t.headMonths / 12 };
  const expected = {
    actual: toNumber(source.actual, 6), avg: source.avg, share: toNumber(Number(t.actual) * 100 / Number(annual), 2),
    people: toNumber(bn(t.people), 6), nonpay: toNumber(bn(t.nonpay), 6),
  };
  const fields = Object.keys(expected).filter(field => display[0][field] !== expected[field]);
  const renderedIntensity = opexPerAvgHeadM(display[0]);
  // Independent unit oracle: VND cents / 1e8 yields VNDm, and 12 person-months make one annual average head.
  const sourceIntensity = Number(t.actual) * 12 / (1e8 * t.headMonths);
  if (fields.length || !Number.isFinite(sourceIntensity) || toNumber(renderedIntensity, 1) !== toNumber(sourceIntensity, 1)) {
    const fieldDetails = fields.map(field => `${field} ${display[0][field]} vs ${expected[field]}`).join(', ');
    mismatches.push(`P6-OPEX: FY2025 ${center}/${name} stale display: ${fieldDetails ? fieldDetails + '; ' : ''}${renderedIntensity.toFixed(1)} vs ${sourceIntensity.toFixed(1)}m VND per average head`);
  }
}
if (mismatches.length) fail(mismatches.join('\nFAIL: '));
console.log('PASS: Page 6 FY2025 function OPEX, headcount denominator and cost intensity (60 planning rows)');
