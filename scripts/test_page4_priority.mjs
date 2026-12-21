#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildAfterWcConcentration, buildCustomerPriority, priorityEligible } from '../site/lib/page4-priority.mjs';

const input = fs.readFileSync(new URL('../data/customer_profitability_synthetic.csv', import.meta.url), 'utf8');
const [header, ...lines] = input.trim().split(/\r?\n/);
const column = header.split(',');
const rows = lines.map(line => {
  const r = Object.fromEntries(line.split(',').map((v, i) => [column[i], v]));
  return {
    id: r.customer_id, net: Number(r.net_sales_vnd_mn), cogs: Number(r.cogs_vnd_mn),
    delivery: Number(r.delivery_vnd_mn), contribution: Number(r.contribution_vnd_mn),
    wc: Number(r.working_capital_cost_vnd_mn), after: Number(r.contribution_after_wc_cost_vnd_mn),
  };
});
assert.equal(rows.length, 24);
const pick = (data, id) => data.find(row => row.id === id);
const replace = (id, patch) => rows.map(row => row.id === id ? { ...row, ...patch } : row);
const ids = result => result.ranked.map(row => row.id);
const cases = result => result.watchlist.map(({ customer, reviewTerms, modeledLoss }) =>
  [customer.id, customer.after, reviewTerms, modeledLoss]);
const baseline = buildCustomerPriority(rows);
const topEight = ['C24','C19','C23','C21','C14','C20','C18','C16'];
assert.deepEqual(ids(baseline), topEight);
assert.deepEqual(cases(baseline), [['C06', 1750, true, false]]);
assert.deepEqual(baseline.withheldIds, []);

// Source-shaped cost stress, not an actual action: positive pre-WC
// contribution of 95m less the unchanged 122m policy charge gives -27m.
const c05 = pick(rows, 'C05');
const revisedContribution = c05.net - c05.cogs - c05.delivery - 3033;
const modeledLoss = revisedContribution - c05.wc;
assert.equal(revisedContribution, 95);
assert.equal(modeledLoss, -27);
const loss = buildCustomerPriority(replace('C05', { contribution: revisedContribution, after: modeledLoss }));
assert.deepEqual(ids(loss), topEight);
assert.deepEqual(cases(loss), [['C06', 1750, true, false], ['C05', -27, false, true]]);
assert.deepEqual(loss.withheldIds, []);

const zero = buildCustomerPriority(replace('C05', { contribution: c05.wc, after: 0 }));
assert.deepEqual(cases(zero), cases(baseline));
assert.deepEqual(zero.withheldIds, []);
for (const patch of [{ net: 0 }, { net: null }, { net: NaN }, { after: null }, { after: -28 }]) {
  const unc = buildCustomerPriority(replace('C05', { contribution: revisedContribution, after: modeledLoss, ...patch }));
  assert.deepEqual(unc.withheldIds, ['C05']);
  assert.deepEqual(cases(unc), cases(baseline));
}
assert.equal(priorityEligible({ ...c05, contribution: revisedContribution, after: modeledLoss - 0.5 }), true);
assert.equal(priorityEligible({ ...c05, contribution: revisedContribution, after: modeledLoss - 0.5001 }), false);

// An untied apparent #1 is not ranked even if its unverified displayed amount rose.
const c24 = pick(rows, 'C24');
const untiedLeader = buildCustomerPriority(replace('C24', { after: c24.after + 1 }));
assert.deepEqual(ids(untiedLeader), ['C19','C23','C21','C14','C20','C18','C16','C22']);
assert.deepEqual(untiedLeader.withheldIds, ['C24']);
assert.deepEqual(cases(untiedLeader), cases(baseline));

const c06 = pick(rows, 'C06');
const both = buildCustomerPriority(replace('C06', { contribution: c06.wc - 1, after: -1 }));
assert.deepEqual(cases(both), [['C06', -1, true, true]]);
assert.deepEqual(ids(both), topEight);
console.log('PASS: Page 4 fixed Top 8 scope, signed eligible review exceptions, true zero and withheld data-quality cases');

// Full-book concentration must not switch to the eligible Top 8 denominator.
const concentration = buildAfterWcConcentration(rows);
assert.equal(concentration.topAmount, 30919);
assert.equal(concentration.portfolioAmount, 100136);
assert.deepEqual(concentration.topFive.map(row => row.id), topEight.slice(0, 5));
assert.equal(buildAfterWcConcentration(replace('C24', { after: c24.after + 1000 })), null);
assert.equal(buildAfterWcConcentration(rows.slice(1)), null);
assert.equal(buildAfterWcConcentration([rows[1], ...rows.slice(1)]), null);
for (const total of [0, -1]) {
  assert.equal(buildAfterWcConcentration(replace('C05', {
    after: total - 97229, contribution: total - 97229 + c05.wc,
  })), null);
}
const tiedLeader = buildAfterWcConcentration(replace('C24', {
  contribution: c24.contribution + 1000, after: c24.after + 1000,
}));
assert.equal(tiedLeader.topAmount, 31919);
assert.equal(tiedLeader.portfolioAmount, 101136);
const lossHeavyPortfolio = buildAfterWcConcentration(replace('C05', {
  after: -70000, contribution: -70000 + c05.wc,
}));
assert.equal(lossHeavyPortfolio.portfolioAmount, 27229);
assert.equal(lossHeavyPortfolio.topAmount, 30919);
assert.ok(lossHeavyPortfolio.topAmount / lossHeavyPortfolio.portfolioAmount > 1);
console.log('PASS: Page 4 Top 5 full-book concentration, signed basis, untied/partial/duplicate/nonpositive safeguards');
