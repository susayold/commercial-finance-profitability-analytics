#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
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
const columns = ['Period', 'CompanyKey', 'ProjectKey', 'ApprovalStatus', 'Decision', 'BudgetCAPEXVND', 'ExpectedAnnualContributionVND', 'PaybackMonths'];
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
