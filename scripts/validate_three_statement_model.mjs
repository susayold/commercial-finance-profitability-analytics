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
add('cash_tie_controls', cashGrainOk && !failedTies.length,
  cashDetail('raw opening and closing cash flow tie to balance sheet within 1 VND', failedTies));
add('cash_movement_controls', cashGrainOk && !failedMovement.length,
  cashDetail('closing less opening = reported net cash = CFO − CAPEX + drawdowns − repayments within 1 VND', failedMovement));
add('cash_roll_forward', cashGrainOk && !failedContinuity.length,
  cashDetail('opening cash equals prior closing cash within 1 VND', failedContinuity));
add('debt_roll_forward', balance.every((row, i) => i === 0 || n(row.debt_closing_vnd) >= 0), 'debt closing non-negative');
add('evidence_boundary', income.every(row => row.evidence_class === 'SIMULATED/DERIVED') && journals.every(row => row.evidence_class === 'SIMULATED'), 'synthetic/derived labels present');
const failures = check.filter(row => !row.ok);
for (const row of check) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.name} — ${row.detail}`);
console.log(`Overall status: ${failures.length ? 'FAIL' : 'PASS'} (${check.length - failures.length}/${check.length} checks passed)`);
if (failures.length) process.exit(1);
