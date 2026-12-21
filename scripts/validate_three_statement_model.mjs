#!/usr/bin/env node
/** Validate integrated statements, trial balance, journals and subledgers. */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const readCsv = file => { const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/); const headers = lines.shift().split(','); return lines.filter(Boolean).map(line => { const values = line.split(','); return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? ''])); }); };
const n = value => Number(value || 0);
const absOk = value => Math.abs(n(value)) <= 1;
const check = [];
const add = (name, ok, detail) => check.push({ name, ok: Boolean(ok), detail });
const stmt = path.join(ROOT, 'data', 'financial_statements');
const acct = path.join(ROOT, 'data', 'accounting');
const income = readCsv(path.join(stmt, 'monthly_income_statement.csv'));
const balance = readCsv(path.join(stmt, 'monthly_balance_sheet.csv'));
const cashflow = readCsv(path.join(stmt, 'monthly_cash_flow.csv'));
const recon = readCsv(path.join(stmt, 'three_statement_reconciliation.csv'));
const tb = readCsv(path.join(acct, 'trial_balance_monthly.csv'));
const tbChecks = readCsv(path.join(acct, 'trial_balance_checks.csv'));
const journals = readCsv(path.join(acct, 'journal_adjustments.csv'));
const subledger = readCsv(path.join(acct, 'subledger_reconciliation.csv'));
const mapping = readCsv(path.join(acct, 'gl_management_mapping.csv'));
const periods = income.map(row => row.period);
add('statement_files_present', income.length > 0 && income.length === balance.length && income.length === cashflow.length, `income=${income.length}; balance=${balance.length}; cashflow=${cashflow.length}`);
add('36_months', income.length === 36, `periods=${income.length}`);
add('periods_unique_and_sorted', new Set(periods).size === periods.length && periods.every((period, i) => i === 0 || period > periods[i - 1]), 'monthly grain');
add('balance_sheet_controls', recon.filter(row => row.control_id === 'BS_BALANCE').every(row => row.status === 'PASS' && absOk(row.residual_vnd)), `checks=${recon.filter(row => row.control_id === 'BS_BALANCE').length}`);
add('retained_earnings_controls', recon.filter(row => row.control_id === 'PAT_RETAINED_EARNINGS').every(row => row.status === 'PASS' && absOk(row.residual_vnd)), 'PAT movement');
add('trial_balance_balances', tbChecks.length === 36 && tbChecks.every(row => row.status === 'PASS' && absOk(row.residual_vnd)), `rows=${tbChecks.length}`);
add('subledger_controls', subledger.length === 180 && subledger.every(row => row.status === 'PASS' && absOk(row.residual_vnd)), `rows=${subledger.length}`);
add('gl_management_mapping', mapping.length === 20 && mapping.every(row => row.account && row.management_line && row.cost_center_rule && row.mapping_status === 'APPROVED_SIMULATED'), `rows=${mapping.length}`);
const journalGroups = new Map();
for (const row of journals) { if (!journalGroups.has(row.entry_id)) journalGroups.set(row.entry_id, []); journalGroups.get(row.entry_id).push(row); }
add('journal_double_entry', journalGroups.size === 36 && [...journalGroups.values()].every(rows => absOk(rows.reduce((a, row) => a + n(row.debit_vnd) - n(row.credit_vnd), 0))), `entries=${journalGroups.size}`);
add('journal_approval_fields', journals.every(row => row.preparer && row.approver && row.approval_status === 'APPROVED_SIMULATED'), 'owner and approval present');

/* Recompute the cash controls from the two exported statements, not the stored PASS rows.
 * These files share a synthetic builder, so this checks export integrity, not bank evidence. */
const monthIndex = period => /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(period)
  ? Number(period.slice(0, 4)) * 12 + Number(period.slice(5)) : NaN;
const cashByMonth = new Map(cashflow.map(row => [row.period, row]));
const balanceByMonth = new Map(balance.map(row => [row.period, row]));
const cashGrainOk = periods.every((period, i) => Number.isFinite(monthIndex(period))
  && (i === 0 || monthIndex(period) === monthIndex(periods[i - 1]) + 1))
  && [[cashflow, cashByMonth], [balance, balanceByMonth]].every(([rows, keys]) =>
    rows.length === periods.length && keys.size === rows.length && periods.every(period => keys.has(period)));
add('cash_period_grain', cashGrainOk, 'one raw cash flow and balance sheet per consecutive statement month');

const cents = raw => {
  if (typeof raw !== 'string' || !/^-?[0-9]+(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.replace(/^-/, '').split('.');
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) * (raw.startsWith('-') ? -1n : 1n);
};
const cashNear = (a, b) => a !== null && b !== null && a - b <= 100n && b - a <= 100n;
const failedTies = [], failedMovement = [], failedContinuity = [];
if (cashGrainOk) periods.forEach((period, i) => {
  const cf = cashByMonth.get(period), bs = balanceByMonth.get(period);
  const [open, close, cfo, capex, draw, repay, net] =
    ['cash_opening_vnd', 'cash_closing_vnd', 'cfo_vnd', 'capex_vnd', 'debt_drawdown_vnd',
      'debt_repayment_vnd', 'net_cash_change_vnd'].map(field => cents(cf[field]));
  if (!cashNear(open, cents(bs.cash_opening_vnd)) || !cashNear(close, cents(bs.cash_closing_vnd))) failedTies.push(period);
  if ([open, close, cfo, capex, draw, repay, net].some(value => value === null)) {
    failedMovement.push(period);
  } else {
    const expected = cfo - capex + draw - repay;
    if (!cashNear(close - open, expected) || !cashNear(net, expected)
        || !cashNear(close - open, net)) failedMovement.push(period);
  }
  if (i > 0 && !cashNear(open, cents(cashByMonth.get(periods[i - 1]).cash_closing_vnd))) failedContinuity.push(period);
});
const cashDetail = (label, bad) => cashGrainOk
  ? label + (bad.length ? `; periods: ${bad.join(', ')}` : '') : `${label}; period-grain check failed`;
/* Validate the archived raw TB, not just its stored control rows. Signed
 * amounts are allowed (e.g. the synthetic cash and equity positions). */
const expectedAccounts = new Set(mapping.map(row => row.account));
const tbByMonth = new Map(periods.map(period => [period, new Map()]));
const tbGrainIssues = new Set(), tbBalanceIssues = [];
if (expectedAccounts.size !== 20 || [...expectedAccounts].some(key => !key || key.trim() !== key)) {
  tbGrainIssues.add('invalid or duplicate account in the archived GL mapping');
}
for (const row of tb) {
  const month = tbByMonth.get(row.period);
  if (!month || !expectedAccounts.has(row.account) || month.has(row.account)) {
    tbGrainIssues.add(`${row.period || 'blank month'}/${row.account || 'blank account'} (invalid or duplicate raw TB key)`);
    continue;
  }
  month.set(row.account, [cents(row.debit_vnd), cents(row.credit_vnd)]);
}
for (const [period, month] of tbByMonth) {
  if (month.size !== expectedAccounts.size) {
    const missing = [...expectedAccounts].filter(key => !month.has(key));
    tbGrainIssues.add(`${period} (missing accounts: ${missing.join(', ')})`);
    continue;
  }
  const amounts = [...month.values()];
  if (amounts.some(([debit, credit]) => debit === null || credit === null)) {
    tbBalanceIssues.push(`${period} (invalid signed amount)`);
    continue;
  }
  const residual = amounts.reduce((total, [debit, credit]) => total + debit - credit, 0n);
  if (!cashNear(residual, 0n)) tbBalanceIssues.push(`${period} (debit less credit: ${residual} hundredths of VND)`);
}
const rawTbGrainOk = cashGrainOk && !tbGrainIssues.size;
add('trial_balance_raw_grain', rawTbGrainOk,
  cashDetail('one raw TB row per archived mapped account and statement month', [...tbGrainIssues]));
add('trial_balance_raw_balance', rawTbGrainOk && !tbBalanceIssues.length,
  rawTbGrainOk ? cashDetail('raw signed debits less credits within 1 VND', tbBalanceIssues)
    : 'not assessed: raw TB account/month coverage failed');


/* The archived synthetic P&L maps sales_fact COGS above gross profit and
 * commission, payment fees, listing fees and freight into separate channel fees.
 * A balanced TB and unchanged PAT cannot show an erroneous cost reclassification. */
function archivedOperatingCost(filename, fields, keyFields, headcountPlan = false) {
  const totals = new Map(), keys = new Set(), issues = new Set();
  const folder = headcountPlan ? ['finance_model', 'final_v1'] : ['operating_inputs'];
  const file = path.join(ROOT, 'data', ...folder, filename);
  if (!fs.existsSync(file)) return { totals, issues: new Set([`${filename} is missing`]) };
  for (const row of readCsv(file)) {
    const month = headcountPlan ? row.Period : row.month;
    const period = month?.slice(0, 7);
    const parts = keyFields.map(field => row[field]);
    const key = JSON.stringify(parts);
    const context = `${filename} ${month || 'blank month'}/${parts.join('/')}`;
    if (!tbByMonth.has(period) || month !== (headcountPlan ? period : `${period}-01`) ||
        (headcountPlan && row.CompanyKey !== 'VN') || parts.some(part => !part || part.trim() !== part)) {
      issues.add(`${context} (invalid month or source key)`); continue;
    }
    if (keys.has(key)) { issues.add(`${context} (duplicate source key)`); continue; }
    keys.add(key);
    const amounts = fields.map(field => cents(row[field]));
    if (amounts.includes(null)) {
      issues.add(`${context} (missing or invalid signed VND: ${fields.filter((_, i) => amounts[i] === null).join('/')})`);
      continue;
    }
    totals.set(period, (totals.get(period) ?? 0n) + amounts.reduce((sum, amount) => sum + amount, 0n));
  }
  return { totals, issues };
}
const costDrivers = [
  [archivedOperatingCost('sales_fact.csv', ['cogs'], ['line_id']), 'cogs_vnd', '5000'],
  [archivedOperatingCost('commercial_costs.csv', ['commission', 'payment_fee', 'listing_fee', 'freight'],
    ['month', 'channel_id', 'sku_id', 'cost_version']), 'channel_fee_vnd', '5100'],
];
function operatingCostSourceIssues(drivers) {
  const issues = drivers.flatMap(([source]) => [...source.issues]);
  if (!rawTbGrainOk) return [...issues, 'raw TB grain not established'];
  for (const row of income) for (const [source, field, account] of drivers) {
    const expected = source.totals.get(row.period) ?? null;
    const [debit, credit] = tbByMonth.get(row.period).get(account) ?? [null, null];
    const posted = debit === null || credit === null ? null : debit - credit;
    if (!cashNear(cents(row[field]), expected)) issues.push(`${row.period}/${field} vs source`);
    if (!cashNear(posted, expected)) issues.push(`${row.period}/TB ${account} vs source`);
  }
  return issues;
}
const costSourceIssues = operatingCostSourceIssues(costDrivers);
add('archived_income_cost_source', rawTbGrainOk && !costSourceIssues.length,
  cashDetail('archived synthetic COGS 5000 and channel fees 5100 vs same-month inputs, within 1 VND',
    costSourceIssues));

const profitIssues = [];
if (cashGrainOk) for (const row of income) {
  const components = ['net_revenue_vnd', 'cogs_vnd', 'channel_fee_vnd', 'trade_spend_vnd',
    'variable_fulfilment_vnd', 'controllable_opex_vnd'];
  const [revenue, cost, fee, trade, fulfil, opex] = components.map(field => cents(row[field]));
  if ([revenue, cost, fee, trade, fulfil, opex].includes(null)) {
    profitIssues.push(`${row.period} (missing or invalid signed P&L component)`);
    continue;
  }
  const gross = revenue - cost, variable = fee + trade + fulfil, contribution = gross - variable;
  for (const [field, value] of Object.entries({
    gross_profit_vnd: gross, commercial_variable_costs_vnd: variable,
    contribution_profit_vnd: contribution, ebitda_project_proxy_vnd: gross - opex,
    ebitda_statement_proxy_vnd: contribution - opex,
  })) if (!cashNear(cents(row[field]), value)) profitIssues.push(`${row.period}/${field}`);
}
add('archived_income_cost_bridge', cashGrainOk && !profitIssues.length,
  cashDetail('archived GP, variable costs, contribution and separate EBITDA proxy bases rebuilt from P&L components, within 1 VND', profitIssues));

// Tie the archived BASE export before illustrative, unposted reclass journals.
// Trade support is sourced from commercial costs, not the separate VN
// headcount-plan OPEX ledger. A reclassification can alter contribution and
// project EBITDA while statement EBITDA and PAT stay fixed.
const tradeSpendSource = archivedOperatingCost('commercial_costs.csv', ['trade_spend', 'rebate', 'writeoff'],
  ['month', 'channel_id', 'sku_id', 'cost_version']);
const tradeOpexSourceIssues = operatingCostSourceIssues([
  [tradeSpendSource, 'trade_spend_vnd', '5200'],
  [archivedOperatingCost('fact_opex_headcount.csv', ['OPEXActualVND'],
    ['Period', 'CompanyKey', 'CostCenterKey'], true), 'controllable_opex_vnd', '6000'],
]);
add('archived_income_trade_opex_source', rawTbGrainOk && !tradeOpexSourceIssues.length,
  cashDetail('archived synthetic pre-journal trade spend 5200 and VN headcount OPEX 6000 vs separate same-month inputs, within 1 VND',
    tradeOpexSourceIssues));

// This is the GL-bridge teaching journal, not a posting to the base TB or P&L.
// The paired lines transfer 1% of that month's raw trade-spend total.
const illustrativeMonths = new Set(), illustrativeIssues = [];
const illustrativeSourceOk = cashGrainOk && !tradeSpendSource.issues.size;
if (illustrativeSourceOk) {
  for (const [id, entry] of journalGroups) {
    const period = entry[0].period;
    const rawTrade = tradeSpendSource.totals.get(period);
    const lines = new Set(entry.map(row => row.line_no));
    if (!id?.trim() || rawTrade === undefined || illustrativeMonths.has(period) || entry.length !== 2 ||
        lines.size !== 2 || [...lines].some(line => !/^[1-9][0-9]*$/.test(line)) ||
        entry.some(row => row.period !== period || row.adjustment_type !== 'reclass')) {
      illustrativeIssues.push(`${period || 'blank month'}/${id || 'blank entry'} (invalid month or journal lines)`);
      continue;
    }
    illustrativeMonths.add(period);
    // Nearest cent on 1% of source cents; half ties go toward +Infinity
    // as in the archive exporter. The explicit zero legs must be numeric.
    const amount = (rawTrade + (rawTrade < 0n ? -49n : 50n)) / 100n;
    const byAccount = new Map(entry.map(row => [row.account, row]));
    const opex = byAccount.get('6000'), trade = byAccount.get('5200');
    if (cents(opex?.debit_vnd) !== amount || cents(opex?.credit_vnd) !== 0n) {
      illustrativeIssues.push(`${period}/6000 (expected debit ${amount} hundredths of VND)`);
    }
    if (cents(trade?.credit_vnd) !== amount || cents(trade?.debit_vnd) !== 0n) {
      illustrativeIssues.push(`${period}/5200 (expected credit ${amount} hundredths of VND)`);
    }
  }
  for (const period of periods) {
    if (!illustrativeMonths.has(period)) illustrativeIssues.push(`${period} (missing reclass)`);
  }
}
add('archived_illustrative_reclass_source', illustrativeSourceOk && !illustrativeIssues.length,
  cashDetail('one unposted simulated 1% trade-spend journal per month: debit 6000 and credit 5200 at exact cents',
    illustrativeSourceOk ? illustrativeIssues : ['archived trade-spend source not established']));
add('cash_tie_controls', cashGrainOk && !failedTies.length,
  cashDetail('raw opening and closing cash flow tie to balance sheet within 1 VND', failedTies));

// Same-builder archived cash ownership, not bank evidence or a funding test.
// Compare signed TB net independently to both closes so tolerances cannot stack.
const cashTbIssues = [];
if (rawTbGrainOk) for (const period of periods) {
  const [debit, credit] = tbByMonth.get(period).get('1000') ?? [null, null];
  const net = debit === null || credit === null ? null : debit - credit;
  if (!cashNear(net, cents(balanceByMonth.get(period).cash_closing_vnd))) cashTbIssues.push(`${period}/TB 1000 vs BS cash`);
  if (!cashNear(net, cents(cashByMonth.get(period).cash_closing_vnd))) cashTbIssues.push(`${period}/TB 1000 vs CF cash`);
}
add('cash_tb_closing_tie', rawTbGrainOk && !cashTbIssues.length,
  cashDetail('archived signed TB 1000 debits less credits vs same-month BS and CF closing cash, within 1 VND',
    rawTbGrainOk ? cashTbIssues : ['raw TB grain not established']));
add('cash_movement_controls', cashGrainOk && !failedMovement.length,
  cashDetail('closing less opening = reported net cash = CFO − CAPEX + drawdowns − repayments within 1 VND', failedMovement));
add('cash_roll_forward', cashGrainOk && !failedContinuity.length,
  cashDetail('opening cash equals prior closing cash within 1 VND', failedContinuity));

/* Re-add both sides of the archived synthetic BS, independently of its
 * printed totals and the saved BS_BALANCE status. Negative balances are valid inputs here. */
const rawBalanceIssues = [];
if (cashGrainOk) for (const period of periods) {
  const bs = balanceByMonth.get(period);
  const [cash, ar, inventory, ppe, ap, debt, equity, assets, liabilitiesEquity, residual] =
    ['cash_closing_vnd', 'ar_closing_vnd', 'inventory_closing_vnd', 'ppe_net_closing_vnd',
      'ap_closing_vnd', 'debt_closing_vnd', 'equity_closing_vnd', 'total_assets_vnd',
      'total_liabilities_equity_vnd', 'balance_check_vnd'].map(field => cents(bs[field]));
  if ([cash, ar, inventory, ppe, ap, debt, equity, assets, liabilitiesEquity, residual].includes(null)) {
    rawBalanceIssues.push(`${period} (missing or invalid signed VND amount)`);
    continue;
  }
  const summedAssets = cash + ar + inventory + ppe, summedLiabilitiesEquity = ap + debt + equity;
  if (!cashNear(assets, summedAssets)) rawBalanceIssues.push(`${period}/assets total`);
  if (!cashNear(liabilitiesEquity, summedLiabilitiesEquity)) rawBalanceIssues.push(`${period}/liabilities and equity total`);
  if (!cashNear(summedAssets - summedLiabilitiesEquity, 0n)) rawBalanceIssues.push(`${period}/component balance`);
  if (!cashNear(assets - liabilitiesEquity, 0n) || !cashNear(residual, 0n)
      || !cashNear(residual, assets - liabilitiesEquity)) rawBalanceIssues.push(`${period}/signed reported residual`);
}
add('balance_sheet_raw_totals', cashGrainOk && !rawBalanceIssues.length,
  cashDetail('archived BS component totals, balance and signed reported residual within 1 VND', rawBalanceIssues));
/* Match only the archived synthetic project schedule. Cash payments are a
 * separate source field from additions; net PP&E starts at zero in this case. */
const fixedAssets = path.join(ROOT, 'data', 'finance_model', 'final_v1', 'fact_capex.csv');
const projectIds = new Set(['P-001', 'P-002', 'P-003', 'P-004', 'P-005', 'P-006']);
const assetsByMonth = new Map(periods.map(period => [period, new Map()]));
const assetSourceIssues = new Set(), capexPaymentIssues = [], ppeRollIssues = [];
const assetDepreciationIssues = [];
if (!fs.existsSync(fixedAssets)) assetSourceIssues.add('missing synthetic fact_capex.csv');
for (const row of fs.existsSync(fixedAssets) ? readCsv(fixedAssets) : []) {
  const month = assetsByMonth.get(row.Period);
  if (!month || row.CompanyKey !== 'VN' || row.EvidenceClass !== 'SIMULATED'
      || !projectIds.has(row.ProjectKey) || month.has(row.ProjectKey)) {
    assetSourceIssues.add(`${row.Period || 'blank month'}/${row.ProjectKey || 'blank project'} (invalid or duplicate source key)`);
    continue;
  }
  month.set(row.ProjectKey, ['ActualCAPEXVND', 'DepreciationVND', 'CashPaymentVND'].map(field => cents(row[field])));
}
if (cashGrainOk) for (const [i, period] of periods.entries()) {
  const projects = assetsByMonth.get(period);
  if (projects.size !== projectIds.size) {
    assetSourceIssues.add(`${period} (missing project)`);
    continue;
  }
  let additions = 0n, depreciation = 0n, paid = 0n, valid = true;
  for (const [project, [addition, da, payment]] of projects) {
    if ([addition, da, payment].includes(null)) {
      assetSourceIssues.add(`${period}/${project} (invalid source amount)`);
      valid = false;
      continue;
    }
    additions += addition; depreciation += da; paid += payment;
  }
  if (!valid) continue;
  const prior = i ? cents(balanceByMonth.get(periods[i - 1]).ppe_net_closing_vnd) : 0n;
  const closing = cents(balanceByMonth.get(period).ppe_net_closing_vnd);
  if (prior === null || !cashNear(closing, prior + additions - depreciation)) ppeRollIssues.push(period);
  if (!cashNear(cents(cashByMonth.get(period).capex_vnd), paid)) capexPaymentIssues.push(period);
  // The archive's scheduled depreciation is non-cash, and owned by the
  // six-project schedule, not by agreement between the exported IS and CF.
  if (!cashNear(depreciation, cents(income[i].depreciation_vnd))) {
    assetDepreciationIssues.push(`${period}/IS D&A`);
  }
  if (!cashNear(depreciation, cents(cashByMonth.get(period).depreciation_vnd))) {
    assetDepreciationIssues.push(`${period}/CF D&A`);
  }
  if (rawTbGrainOk) {
    const [debit, credit] = tbByMonth.get(period).get('6100') ?? [null, null];
    if (!cashNear(depreciation, debit === null || credit === null ? null : debit - credit)) {
      assetDepreciationIssues.push(`${period}/TB 6100`);
    }
  }
}
const assetSourceOk = cashGrainOk && !assetSourceIssues.size;
add('fixed_asset_source_grain', assetSourceOk,
  cashDetail('one archived synthetic VN schedule row per project and statement month', [...assetSourceIssues]));
add('cash_capex_payment_tie', assetSourceOk && !capexPaymentIssues.length,
  cashDetail('archived positive-outflow cash-flow CapEx vs same-month scheduled cash payments within 1 VND', capexPaymentIssues));
add('ppe_net_roll_forward', assetSourceOk && !ppeRollIssues.length,
  cashDetail('archived net PP&E = prior net PP&E + additions - source depreciation within 1 VND', ppeRollIssues));
add('archived_depreciation_source', assetSourceOk && rawTbGrainOk && !assetDepreciationIssues.length,
  cashDetail('archived same-month scheduled depreciation vs IS expense, CF addback and signed TB 6100, within 1 VND',
    assetSourceOk && rawTbGrainOk ? assetDepreciationIssues : ['fixed asset or raw TB grain not established']));

/* Archived synthetic equity has no non-PAT movements. Account 3000
 * carries signed opening equity, not the closing balance. */
const equityTb = new Map(), equityTbIssues = new Set();
const equityPatIssues = [], equityCarryIssues = [];
for (const row of tb.filter(row => row.account === '3000')) {
  if (!balanceByMonth.has(row.period) || equityTb.has(row.period)) {
    equityTbIssues.add(`${row.period || 'blank month'}/3000 (duplicate or unexpected)`);
    continue;
  }
  const debit = cents(row.debit_vnd), credit = cents(row.credit_vnd);
  equityTb.set(row.period, debit === null || credit === null ? null : credit - debit);
}
if (cashGrainOk) for (const [i, incomeRow] of income.entries()) {
  const period = incomeRow.period, bs = balanceByMonth.get(period);
  const opening = cents(bs.equity_opening_vnd), closing = cents(bs.equity_closing_vnd);
  if (opening === null || closing === null
      || !cashNear(closing - opening, cents(incomeRow.pat_proxy_vnd))) equityPatIssues.push(period);
  if (i && !cashNear(opening, cents(balanceByMonth.get(periods[i - 1]).equity_closing_vnd))) {
    equityCarryIssues.push(period);
  }
  if (!equityTb.has(period)) equityTbIssues.add(`${period}/3000 (missing)`);
  else if (!cashNear(opening, equityTb.get(period))) equityTbIssues.add(`${period}/3000`);
}
add('equity_pat_movement', cashGrainOk && !equityPatIssues.length,
  cashDetail('archived signed equity closing less opening = same-month PAT within 1 VND', equityPatIssues));
add('equity_prior_close', cashGrainOk && !equityCarryIssues.length,
  cashDetail('archived equity opening = prior closing within 1 VND', equityCarryIssues));
add('equity_tb_opening_tie', cashGrainOk && !equityTbIssues.size,
  cashDetail('archived opening equity = same-month TB 3000 credit less debit within 1 VND', [...equityTbIssues]));

/* Same-month cross-export ties within the synthetic archive. Test PAT and
 * depreciation separately before independently recomposing indirect CFO from
 * the cash-flow lines; a net cash roll-forward alone cannot establish either. */
const patDepIssues = [], cfoCompositionIssues = [];
if (cashGrainOk) for (const incomeRow of income) {
  const period = incomeRow.period, cf = cashByMonth.get(period);
  const [pat, depreciation, ar, inventory, ap, reportedCfo] =
    ['pat_proxy_vnd', 'depreciation_vnd', 'change_ar_vnd', 'change_inventory_vnd',
      'change_ap_vnd', 'cfo_vnd'].map(field => cents(cf[field]));
  if (!cashNear(pat, cents(incomeRow.pat_proxy_vnd))) patDepIssues.push(`${period}/PAT`);
  if (!cashNear(depreciation, cents(incomeRow.depreciation_vnd))) patDepIssues.push(`${period}/D&A`);
  if ([pat, depreciation, ar, inventory, ap, reportedCfo].includes(null)
      || !cashNear(reportedCfo, pat + depreciation - ar - inventory + ap)) cfoCompositionIssues.push(period);
}
add('cash_income_start_ties', cashGrainOk && !patDepIssues.length,
  cashDetail('archived cash-flow PAT and D&A each tie to same-month income statement within 1 VND', patDepIssues));
add('cash_cfo_composition', cashGrainOk && !cfoCompositionIssues.length,
  cashDetail('indirect CFO = PAT + D&A - change in AR - change in inventory + change in AP within 1 VND', cfoCompositionIssues));

/* Test reported working-capital legs separately: compensating changes can
 * leave CFO, cash and total NWC unchanged. Same-month source movements tie
 * to CF; closing stocks tie separately to BS and raw TB (not saved PASS flags).
 * Scope is the archived synthetic ledger, not Page 7 or physical stock. */
const wcClosingIssues = [];
// Archived generator only: the product master owns standard cost per unit.
// These are carrying-value inputs, not a physical stock count or an NRV test.
const inventoryMasterFile = path.join(ROOT, 'data', 'operating_inputs', 'product_master.csv');
const inventoryStandardCost = new Map(), inventoryCostMasterIssues = [];
if (!fs.existsSync(inventoryMasterFile)) inventoryCostMasterIssues.push('missing synthetic product_master.csv');
for (const row of fs.existsSync(inventoryMasterFile) ? readCsv(inventoryMasterFile) : []) {
  const sku = row.sku_id, standard = cents(row.standard_cogs);
  if (!sku || sku.trim() !== sku || inventoryStandardCost.has(sku) || standard === null || standard < 0n) {
    inventoryCostMasterIssues.push(`${sku || 'blank SKU'} (invalid or duplicate standard cost)`);
    continue;
  }
  inventoryStandardCost.set(sku, standard);
}
if (inventoryStandardCost.size !== 36) inventoryCostMasterIssues.push('expected 36 archived product costs');
const inventoryValuationIssues = [];
let inventorySourceGrainOk = false;
for (const [leg, filename, keyFields, expectedCount, account, normalSign] of [
  ['ar', 'receivables.csv', ['customer_id'], 24, '1100', 1n],
  ['ap', 'payables.csv', ['supplier_id'], 4, '2000', -1n],
  ['inventory', 'inventory.csv', ['warehouse_id', 'sku_id'], 72, '1200', 1n],
]) {
  const file = path.join(ROOT, 'data', 'operating_inputs', filename);
  const source = fs.existsSync(file) ? readCsv(file) : [];
  const buckets = new Map(periods.map(period => [period, new Map()]));
  const issues = new Set();
  if (!fs.existsSync(file)) issues.add(`missing synthetic ${filename}`);
  for (const row of source) {
    const period = row.month?.slice(0, 7), parts = keyFields.map(field => row[field]);
    const key = JSON.stringify(parts), displayKey = parts.join('/');
    const bucket = buckets.get(period);
    if (!bucket || row.month !== `${period}-01` || parts.some(id => !id || id.trim() !== id) || bucket.has(key)) {
      issues.add(`${row.month || 'blank month'}/${displayKey || 'blank key'} (invalid or duplicate source key)`);
      continue;
    }
    let open, close;
    if (leg === 'inventory') {
      const units = cents(row.opening_units), cost = cents(row.unit_cost);
      close = cents(row.inventory_value);
      if (!inventoryCostMasterIssues.length) {
        const masterCost = inventoryStandardCost.get(row.sku_id);
        const closingUnits = cents(row.closing_units);
        const context = `${period}/${displayKey}`;
        if (masterCost === undefined || cost !== masterCost) {
          inventoryValuationIssues.push(`${context} (unit cost vs product master)`);
        }
        if (masterCost === undefined || closingUnits === null || closingUnits < 0n || closingUnits % 100n !== 0n ||
            close !== closingUnits / 100n * masterCost) {
          inventoryValuationIssues.push(`${context} (closing value vs whole units × standard cost)`);
        }
      }
      open = units !== null && units >= 0n && units % 100n === 0n && cost !== null && cost >= 0n
        ? units / 100n * cost : null;
      if (close !== null && close < 0n) close = null;
    } else {
      open = cents(row[`opening_${leg}`]);
      close = cents(row[`closing_${leg}`]);
    }
    if (open === null || close === null) issues.add(`${period}/${displayKey} (invalid source amount)`);
    bucket.set(key, open === null || close === null ? null : [close - open, close]);
  }
  const firstKeys = buckets.get(periods[0]) ?? new Map();
  let sourceValid = !issues.size;
  for (const [period, bucket] of buckets) {
    if (bucket.size !== expectedCount || [...bucket.keys()].some(key => !firstKeys.has(key))) {
      issues.add(`${period} (missing or unexpected source key)`);
      sourceValid = false;
      continue;
    }
    const stocks = [...bucket.values()];
    if (stocks.includes(null)) continue;
    const reported = cents(cashByMonth.get(period)?.[`change_${leg}_vnd`]);
    if (!cashNear(stocks.reduce((total, [movement]) => total + movement, 0n), reported)) {
      issues.add(`${period} (cash-flow attribution mismatch)`);
    }
    if (!rawTbGrainOk) continue;
    const closing = stocks.reduce((total, [, close]) => total + close, 0n);
    if (!cashNear(closing, cents(balanceByMonth.get(period)[`${leg}_closing_vnd`]))) {
      wcClosingIssues.push(`${period}/BS closing ${leg}`);
    }
    const [debit, credit] = tbByMonth.get(period).get(account) ?? [null, null];
    const posted = debit === null || credit === null ? null : (debit - credit) * normalSign;
    if (!cashNear(closing, posted)) wcClosingIssues.push(`${period}/TB ${account}`);
  }
  if (!sourceValid) {
    wcClosingIssues.push(`${filename} (source coverage or amount invalid)`);
  }
  if (leg === 'inventory') inventorySourceGrainOk = sourceValid;
  add(`cash_${leg}_movement_source`, cashGrainOk && !issues.size,
    'archived synthetic same-month closing less opening vs separate cash-flow movement, within 1 VND'
      + (issues.size ? `; ${[...issues].join(', ')}` : ''));
}
add('working_capital_closing_stock_ties', rawTbGrainOk && !wcClosingIssues.length,
  cashDetail('same-month archived AR, inventory and AP closing source vs BS and signed TB 1100/1200/2000, within 1 VND',
    rawTbGrainOk ? wcClosingIssues : ['raw TB grain not established']));
add('archived_inventory_standard_cost_valuation',
  cashGrainOk && inventorySourceGrainOk && !inventoryCostMasterIssues.length && !inventoryValuationIssues.length,
  cashDetail('archived closing SKU/warehouse value = whole units × product-master standard cost at exact cents',
    [...inventoryCostMasterIssues, ...inventoryValuationIssues,
      ...(!inventorySourceGrainOk ? ['inventory source grain or amount upstream failed'] : [])]));
/* Archived synthetic financing only. Match each source facility and month to the
 * exports, not the stored DEBT_TIE/PASS rows and not the FY26/FY27 schedules. */
const debtFile = path.join(ROOT, 'data', 'operating_inputs', 'debt.csv');
const debtRows = fs.existsSync(debtFile) ? readCsv(debtFile) : [];
const facilityKeys = ['RCF', 'TERM'];
const debtByMonth = new Map(periods.map(period => [period, new Map()]));
const tbDebtByMonth = new Map();
const debtGrainIssues = new Set(), debtRollIssues = new Set(), debtTieIssues = new Set(), debtCashIssues = new Set();
if (!fs.existsSync(debtFile)) debtGrainIssues.add('missing synthetic debt.csv');
for (const row of debtRows) {
  const period = row.month?.slice(0, 7), facility = row.facility_id;
  const month = debtByMonth.get(period);
  if (!month || row.month !== period + '-01' || !facilityKeys.includes(facility) || month.has(facility)) {
    debtGrainIssues.add(`${row.month || 'blank month'}/${facility || 'blank facility'}`);
    continue;
  }
  month.set(facility, ['opening_balance', 'drawdown', 'repayment', 'closing_balance', 'interest_expense'].map(field => cents(row[field])));
}
for (const row of tb.filter(row => row.account === '2500')) {
  if (!debtByMonth.has(row.period) || tbDebtByMonth.has(row.period)) {
    debtGrainIssues.add(`${row.period || 'blank month'}/2500 (duplicate or unexpected)`);
    continue;
  }
  const debit = cents(row.debit_vnd), credit = cents(row.credit_vnd);
  tbDebtByMonth.set(row.period, debit === null || credit === null ? null : credit - debit);
}
periods.forEach((period, i) => {
  const month = debtByMonth.get(period);
  if (month.size !== facilityKeys.length) debtGrainIssues.add(`${period} (missing facility)`);
  if (!tbDebtByMonth.has(period)) debtGrainIssues.add(`${period}/2500 (missing)`);
  if (month.size !== facilityKeys.length) return;
  let closing = 0n, grossDraw = 0n, grossRepay = 0n, valid = true;
  for (const facility of facilityKeys) {
    const [opening, draw, repay, close] = month.get(facility);
    if ([opening, draw, repay, close].some(value => value === null || value < 0n)) {
      debtRollIssues.add(`${period}/${facility} (missing, invalid or negative source amount)`);
      valid = false;
      continue;
    }
    const previous = i ? debtByMonth.get(periods[i - 1]).get(facility) : null;
    if (!cashNear(close, opening + draw - repay) || (i && !cashNear(opening, previous?.[3] ?? null))) {
      debtRollIssues.add(`${period}/${facility}`);
    }
    closing += close;
    grossDraw += draw;
    grossRepay += repay;
  }
  if (!valid) return;
  const balanceDebt = cents(balanceByMonth.get(period)?.debt_closing_vnd);
  if ((i && balanceDebt !== null && balanceDebt < 0n) || !cashNear(closing, balanceDebt)
      || !cashNear(closing, tbDebtByMonth.get(period) ?? null)) debtTieIssues.add(period);
  const cf = cashByMonth.get(period);
  if (!cashNear(grossDraw, cents(cf?.debt_drawdown_vnd))
      || !cashNear(grossRepay, cents(cf?.debt_repayment_vnd))) debtCashIssues.add(period);
});
const debtDetail = (label, issues) => label + (issues.size ? `; ${[...issues].join(', ')}` : '');
const debtGrainOk = cashGrainOk && !debtGrainIssues.size;
add('debt_source_grain', debtGrainOk, debtDetail(
  'one synthetic RCF and TERM source row and one TB account 2500 per statement month', debtGrainIssues));
add('debt_roll_forward', debtGrainOk && !debtRollIssues.size,
  debtDetail('per facility: prior close and opening + draws - repayments, within 1 VND', debtRollIssues));
add('debt_export_balance_ties', debtGrainOk && !debtRollIssues.size && !debtTieIssues.size,
  debtDetail('synthetic source closing debt vs BS and TB 2500 credit less debit, within 1 VND', debtTieIssues));
add('debt_export_gross_cash_ties', debtGrainOk && !debtRollIssues.size && !debtCashIssues.size,
  debtDetail('synthetic source gross draws and repayments separately vs CF, within 1 VND', debtCashIssues));
/* Archived expense evidence only: neither financing cash paid nor actual tax.
 * Tie pre-journal expense to the signed RCF/TERM source, then redo the
 * builder's loss-floor / 20% tax proxy using bigint cents. */
const archivedFinanceSourceIssues = [], archivedEarningsIssues = [];
if (debtGrainOk && rawTbGrainOk) for (const row of income) {
  const month = debtByMonth.get(row.period);
  const amounts = facilityKeys.map(facility => month.get(facility)[4]);
  const reported = cents(row.finance_cost_vnd);
  if (amounts.includes(null)) {
    for (const [i, value] of amounts.entries()) if (value === null) {
      archivedFinanceSourceIssues.push(`${row.period}/${facilityKeys[i]} missing or invalid interest_expense`);
    }
  } else {
    const expected = amounts.reduce((sum, value) => sum + value, 0n);
    const [debit, credit] = tbByMonth.get(row.period).get('6200') ?? [null, null];
    if (!cashNear(reported, expected)) archivedFinanceSourceIssues.push(`${row.period}/finance_cost_vnd vs source`);
    if (!cashNear(debit === null || credit === null ? null : debit - credit, expected)) {
      archivedFinanceSourceIssues.push(`${row.period}/TB 6200 vs source`);
    }
  }
}
add('archived_finance_expense_source', debtGrainOk && rawTbGrainOk && !archivedFinanceSourceIssues.length,
  cashDetail('archived synthetic finance expense vs same-month RCF/TERM interest expense and signed TB 6200, within 1 VND',
    debtGrainOk && rawTbGrainOk ? archivedFinanceSourceIssues : ['debt and raw TB grain not established']));
if (rawTbGrainOk) for (const row of income) {
  const [ebitda, da, finance] = ['ebitda_statement_proxy_vnd', 'depreciation_vnd', 'finance_cost_vnd'].map(field => cents(row[field]));
  if ([ebitda, da, finance].includes(null)) {
    archivedEarningsIssues.push(`${row.period} (missing or invalid signed earnings component)`);
    continue;
  }
  const ebit = ebitda - da, pbt = ebit - finance;
  const tax = pbt > 0n ? (pbt * 20n + 50n) / 100n : 0n;
  for (const [field, expected] of Object.entries({
    ebit_proxy_vnd: ebit, pbt_proxy_vnd: pbt, tax_proxy_vnd: tax, pat_proxy_vnd: pbt - tax,
  })) if (!cashNear(cents(row[field]), expected)) archivedEarningsIssues.push(`${row.period}/${field}`);
  const [debit, credit] = tbByMonth.get(row.period).get('6300') ?? [null, null];
  if (!cashNear(debit === null || credit === null ? null : debit - credit, tax)) {
    archivedEarningsIssues.push(`${row.period}/TB 6300 vs modeled tax`);
  }
}
add('archived_below_ebit_bridge', rawTbGrainOk && !archivedEarningsIssues.length,
  cashDetail('archived statement EBITDA less D&A, finance expense, and 20% of positive PBT only (synthetic tax proxy), within 1 VND',
    rawTbGrainOk ? archivedEarningsIssues : ['raw TB grain not established']));
add('evidence_boundary', income.every(row => row.evidence_class === 'SIMULATED/DERIVED') && journals.every(row => row.evidence_class === 'SIMULATED'), 'synthetic/derived labels present');
const failures = check.filter(row => !row.ok);
for (const row of check) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.name} — ${row.detail}`);
console.log(`Overall status: ${failures.length ? 'FAIL' : 'PASS'} (${check.length - failures.length}/${check.length} checks passed)`);
if (failures.length) process.exit(1);
