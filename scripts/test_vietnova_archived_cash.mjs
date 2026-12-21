#!/usr/bin/env node
/** Smoke the archived synthetic VietNova cash controls via the actual validator CLI. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('./validate_three_statement_model.mjs', import.meta.url));
const root = path.resolve(path.dirname(validator), '..');
const statements = ['monthly_income_statement', 'monthly_balance_sheet', 'monthly_cash_flow', 'three_statement_reconciliation'];
const accounting = ['trial_balance_monthly', 'trial_balance_checks', 'journal_adjustments', 'subledger_reconciliation', 'gl_management_mapping'];
const cf = 'data/financial_statements/monthly_cash_flow.csv';
const bs = 'data/financial_statements/monthly_balance_sheet.csv';
const tb = 'data/accounting/trial_balance_monthly.csv';
const is = 'data/financial_statements/monthly_income_statement.csv';
const salesSource = 'data/operating_inputs/sales_fact.csv';
const feesSource = 'data/operating_inputs/commercial_costs.csv';
const opexSource = 'data/finance_model/final_v1/fact_opex_headcount.csv';
const assetSource = 'data/finance_model/final_v1/fact_capex.csv';
const originals = new Map([
  ...statements.map(name => `data/financial_statements/${name}.csv`),
  ...accounting.map(name => `data/accounting/${name}.csv`),
  'data/operating_inputs/debt.csv',
  'data/operating_inputs/receivables.csv',
  'data/operating_inputs/payables.csv',
  'data/operating_inputs/inventory.csv',
  'data/operating_inputs/product_master.csv',
  assetSource, salesSource, feesSource, opexSource,
].map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]));

function change(source, period, updates, account, keyField = 'account') {
  const lines = source.split(/\r?\n/);
  // The archived statement CSVs use flat, unquoted fields; fail if that changes.
  const header = lines[0].split(',');
  const accountColumn = header.indexOf(keyField);
  if (account !== undefined) assert.ok(accountColumn >= 0);
  const idx = lines.findIndex(line => {
    const fields = line.split(',');
    return fields[0] === period && (account === undefined || fields[accountColumn] === account);
  });
  assert.ok(idx > 0);
  const row = lines[idx].split(',');
  assert.equal(row.length, header.length);
  for (const [key, update] of Object.entries(updates)) {
    const col = header.indexOf(key);
    assert.ok(col >= 0);
    row[col] = typeof update === 'function' ? update(row[col]) : update;
  }
  lines[idx] = row.join(',');
  return lines.join('\n');
}

const add = amount => value => String(BigInt(value) + BigInt(amount));
const december = (file, updates) => [file, change(originals.get(file), '2025-12', updates)];

function run(overrides = []) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'vietnova-archived-cash-'));
  try {
    const inputs = new Map([...originals, ...overrides]);
    for (const [file, content] of inputs) {
      const destination = path.join(temporary, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, content, 'utf8');
    }
    const result = spawnSync(process.execPath, [validator], { cwd: temporary, encoding: 'utf8' });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return result;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

let count = 0;
function check(name, overrides, expected, checkDetail) {
  const result = run(overrides);
  assert.equal(result.status, expected, `${name}\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, checkDetail);
  console.log(`PASS ${name}`);
  count++;
}

check('exact 36-month archived source', [], 0, /PASS cash_movement_controls[^]*PASS balance_sheet_raw_totals/);
for (const key of ['cfo_vnd', 'capex_vnd', 'debt_drawdown_vnd', 'debt_repayment_vnd', 'net_cash_change_vnd']) {
  check(`December ${key} +1m with stale reported stock/checks`, [december(cf, { [key]: add(1_000_000) })],
    1, /FAIL cash_movement_controls .*2025-12/);
}
check('December blank CAPEX is not numeric zero', [december(cf, { capex_vnd: '' })], 1, /FAIL cash_movement_controls .*2025-12/);
check('1 VND within tolerance', [december(cf, { cfo_vnd: add(1) })], 0, /PASS cash_movement_controls/);
check('2 VND outside tolerance', [december(cf, { cfo_vnd: add(2) })], 1, /FAIL cash_movement_controls .*2025-12/);
check('December BS cash tie recomputed', [december(bs, { cash_closing_vnd: add(1_000_000) })],
  1, /FAIL cash_tie_controls .*2025-12/);
const stocks = { cash_opening_vnd: add(1_000_000), cash_closing_vnd: add(1_000_000) };
check('December prior-close continuity independent of equal offset stocks', [december(cf, stocks), december(bs, stocks)],
  1, /FAIL cash_roll_forward .*2025-12/);
for (const file of [cf, bs]) {
  check(`duplicate month key in ${path.basename(file)}`, [december(file, { period: '2025-11' })], 1, /FAIL cash_period_grain/);
}
check('wrong month key with unchanged row count', [december(cf, { period: '2025-00' })], 1, /FAIL cash_period_grain/);
check('December paired gross debt flows preserve cash net but fail the source tie', [
  december(cf, { debt_drawdown_vnd: add(1_000_000), debt_repayment_vnd: add(1_000_000) }),
], 1, /FAIL debt_export_gross_cash_ties .*2025-12/);
const raisedDebt = change(originals.get(tb), '2025-12', { credit_vnd: add(1_000_000) }, '2500');
const balancedTb = change(raisedDebt, '2025-12', { debit_vnd: add(1_000_000) }, '3000');
check('December matching BS and TB debt +1m with offsetting equity still fails the source tie', [
  december(bs, { debt_closing_vnd: add(1_000_000), equity_opening_vnd: add(-1_000_000), equity_closing_vnd: add(-1_000_000) }),
  [tb, balancedTb],
], 1, /FAIL debt_export_balance_ties .*2025-12/);
const assetReclass = amount => [
  december(bs, { ar_closing_vnd: add(-amount), inventory_closing_vnd: add(amount) }),
  [tb, change(change(originals.get(tb), '2025-12', { debit_vnd: add(-amount) }, '1100'),
    '2025-12', { debit_vnd: add(amount) }, '1200')],
];
check('December AR to inventory reclass preserves NWC, CF and both balanced exports but changes source stocks',
  assetReclass(100_000_000), 1,
  /FAIL working_capital_closing_stock_ties [^\n]*2025-12\/BS closing ar[^\n]*2025-12\/TB 1100[^\n]*2025-12\/BS closing inventory[^\n]*2025-12\/TB 1200/);
check('December stock ties allow 1 VND inclusive per closing leg', assetReclass(1), 0,
  /PASS working_capital_closing_stock_ties/);
check('December stock ties reject more than 1 VND per closing leg', assetReclass(2), 1,
  /FAIL working_capital_closing_stock_ties [^\n]*2025-12/);

const apAsAsset = change(originals.get(tb), '2025-12', { credit_vnd: add(1_000_000) }, '2000');
check('December AP credit and inventory debit gross-up keeps TB balanced; independently reject TB with BS intact', [
  [tb, change(apAsAsset, '2025-12', { debit_vnd: add(1_000_000) }, '1200')],
], 1, /FAIL working_capital_closing_stock_ties [^\n]*2025-12\/TB 2000[^\n]*2025-12\/TB 1200/);

const attributionFailure = /FAIL cash_ar_movement_source [^\n]*2025-12[^\n]*\nFAIL cash_ap_movement_source [^\n]*2025-12/;
check('December paired AR/AP changes keep net CFO but fail both source movements', [
  december(cf, { change_ar_vnd: add(1_000_000), change_ap_vnd: add(1_000_000) }),
], 1, attributionFailure);
const cfLines = originals.get(cf).split(/\r?\n/);
const arChangeColumn = cfLines[0].split(',').indexOf('change_ar_vnd');
assert.ok(arChangeColumn >= 0);
const arChange = period => BigInt(cfLines.find(line => line.startsWith(`${period},`)).split(',')[arChangeColumn]);
const dateSubstitution = arChange('2025-11') - arChange('2025-12');
assert.notEqual(dateSubstitution, 0n);
check('November AR reused in December, offset in AP so net CFO is unchanged', [
  december(cf, { change_ar_vnd: add(dateSubstitution), change_ap_vnd: add(dateSubstitution) }),
], 1, attributionFailure);
const arSource = 'data/operating_inputs/receivables.csv';
const sourceLines = originals.get(arSource).split(/\r?\n/);
const sourceMonthCol = sourceLines[0].split(',').indexOf('month');
assert.ok(sourceMonthCol >= 0);
const movedIndex = sourceLines.findIndex(line => line.split(',')[sourceMonthCol] === '2025-12-01');
assert.ok(movedIndex > 0);
const movedRow = sourceLines[movedIndex].split(',');
movedRow[sourceMonthCol] = '2025-11-01';
sourceLines[movedIndex] = movedRow.join(',');
check('December source row moved to November is duplicate there and missing in December',
  [[arSource, sourceLines.join('\n')]], 1,
  /FAIL cash_ar_movement_source [^\n]*2025-11-01[^\n]*duplicate[^\n]*2025-12 \(missing or unexpected source key\)/);
check('December PAT and inventory both +1m keep CFO unchanged but fail the inventory source tie', [
  december(cf, { pat_proxy_vnd: add(1_000_000), change_inventory_vnd: add(1_000_000) }),
], 1, /FAIL cash_inventory_movement_source .*2025-12/);
const inventory = 'data/operating_inputs/inventory.csv';
function changeStockValuation(text, month, warehouse, sku, changes) {
  const lines = text.split(/\r?\n/), header = lines[0].split(',');
  const [m, w, s] = ['month', 'warehouse_id', 'sku_id'].map(field => header.indexOf(field));
  const i = lines.findIndex(line => {
    const cells = line.split(',');
    return cells[m] === month && cells[w] === warehouse && cells[s] === sku;
  });
  assert.ok(i > 0);
  const cells = lines[i].split(',');
  for (const [field, update] of Object.entries(changes)) {
    const col = header.indexOf(field);
    assert.ok(col >= 0);
    cells[col] = typeof update === 'function' ? update(cells[col]) : update;
  }
  lines[i] = cells.join(',');
  return lines.join('\n');
}
const stockSource = originals.get(inventory);
const decemberWarehousePair = cents => changeStockValuation(
  changeStockValuation(stockSource, '2025-12-01', 'WH_N', 'SKU034', { inventory_value: addCents(cents) }),
  '2025-12-01', 'WH_S', 'SKU034', { inventory_value: addCents(-cents) });
const bothStockLegs = /FAIL archived_inventory_standard_cost_valuation [^\n]*2025-12\/WH_N\/SKU034[^\n]*2025-12\/WH_S\/SKU034/;
check('offsetting warehouse values preserve the SKU and month totals but do not tie to their quantities',
  [[inventory, decemberWarehousePair(1_000_000_001n)]], 1, bothStockLegs);
check('offsetting one-cent warehouse valuation errors are still invalid under exact standard costs',
  [[inventory, decemberWarehousePair(1n)]], 1, bothStockLegs);
const janCosts = [
  ['WH_N', 'SKU001', 1385n, -200n], ['WH_S', 'SKU001', 1603n, 100n], ['WH_N', 'SKU012', 1167n, 100n],
];
const copiedRowCost = janCosts.reduce((rows, [warehouse, sku, units, delta]) =>
  changeStockValuation(rows, '2023-01-01', warehouse, sku,
    { unit_cost: addCents(delta), inventory_value: addCents(units * delta) }), stockSource);
check('copied unit costs and recomputed line values match internally but not the master; period stocks stay equal',
  [[inventory, copiedRowCost]], 1,
  /FAIL archived_inventory_standard_cost_valuation [^\n]*2023-01\/WH_N\/SKU001 \(unit cost vs product master\)/);
check('blank closing quantity cannot stand in for the legitimate zero inventory value',
  [[inventory, changeStockValuation(stockSource, '2025-12-01', 'WH_N', 'SKU016', { closing_units: '' })]], 1,
  /FAIL archived_inventory_standard_cost_valuation [^\n]*2025-12\/WH_N\/SKU016/);
const master = 'data/operating_inputs/product_master.csv';
const masterRows = originals.get(master).split(/\r?\n/);
check('duplicate archived product standard cost cannot silently select one row',
  [[master, [...masterRows.filter(Boolean), masterRows[1]].join('\n')]], 1,
  /FAIL archived_inventory_standard_cost_valuation [^\n]*SKU001 \(invalid or duplicate standard cost\)/);
const inventoryLines = originals.get(inventory).split(/\r?\n/);
const inventoryHeader = inventoryLines[0].split(',');
const stockCols = ['month', 'opening_units', 'inventory_value'].map(field => inventoryHeader.indexOf(field));
assert.ok(stockCols.every(i => i >= 0));
const zeroStockIndex = inventoryLines.findIndex(line => {
  const [month, openingUnits, closingValue] = stockCols.map(column => line.split(',')[column]);
  return month === '2025-12-01' && openingUnits === '0' && closingValue === '0';
});
assert.ok(zeroStockIndex > 0);
inventoryLines.splice(zeroStockIndex, 1);
check('December missing zero-stock warehouse/SKU fails coverage despite unchanged stock sums',
  [[inventory, inventoryLines.join('\n')]], 1,
  /FAIL cash_inventory_movement_source .*2025-12 \(missing or unexpected source key\)/);
check('December offsetting PAT and D&A preserve CFO but fail both income statement ties', [
  december(cf, { pat_proxy_vnd: add(-1_000_000), depreciation_vnd: add(1_000_000) }),
], 1, /FAIL cash_income_start_ties .*2025-12\/PAT, 2025-12\/D&A\nPASS cash_cfo_composition/);
check('December equal CFO and CAPEX increases preserve net cash but fail indirect CFO composition', [
  december(cf, { cfo_vnd: add(1_000_000), capex_vnd: add(1_000_000) }),
], 1, /PASS cash_income_start_ties [^\n]*\nFAIL cash_cfo_composition .*2025-12/);
const balancingAssets = {
  ppe_net_closing_vnd: add(1_000_000), total_assets_vnd: add(1_000_000),
  equity_closing_vnd: add(1_000_000), total_liabilities_equity_vnd: add(1_000_000),
};
check('December balanced assets and closing equity still fail the independent PAT movement tie',
  [december(bs, balancingAssets)], 1,
  /FAIL equity_pat_movement [^\n]*2025-12\nPASS equity_prior_close [^\n]*\nPASS equity_tb_opening_tie/);
const ppeRaised = change(originals.get(tb), '2025-12', { debit_vnd: add(1_000_000) }, '1500');
const carryBalancedTb = change(ppeRaised, '2025-12', { debit_vnd: add(-1_000_000) }, '3000');
check('December balanced BS and TB retain PAT movement but fail equity carry from November', [
  december(bs, { ...balancingAssets, equity_opening_vnd: add(1_000_000) }), [tb, carryBalancedTb],
], 1, /PASS equity_pat_movement [^\n]*\nFAIL equity_prior_close [^\n]*2025-12\nPASS equity_tb_opening_tie/);
const ppeLowered = change(originals.get(tb), '2025-12', { debit_vnd: add(-1_000_000) }, '1500');
const equityMisclassifiedTb = change(ppeLowered, '2025-12', { debit_vnd: add(1_000_000) }, '3000');
check('December TB still balances but its signed 3000 no longer matches opening equity',
  [[tb, equityMisclassifiedTb]], 1, /FAIL equity_tb_opening_tie .*2025-12\/3000/);
const addWholeSourceVnd = amount => value => {
  assert.match(value, /^-?\d+(?:\.0+)?$/);
  return String(BigInt(value.split('.')[0]) + BigInt(amount));
};
const aprilPayment = change(originals.get(assetSource), '2025-04',
  { CashPaymentVND: addWholeSourceVnd(-1_000_000) }, 'P-001', 'ProjectKey');
const rephasedPayment = change(aprilPayment, '2025-05',
  { CashPaymentVND: addWholeSourceVnd(1_000_000) }, 'P-001', 'ProjectKey');
check('April-to-May schedule payment rephase keeps FY payments but fails monthly cash tie', [
  [assetSource, rephasedPayment],
], 1, /FAIL cash_capex_payment_tie [^\n]*2025-04, 2025-05\nPASS ppe_net_roll_forward/);
check('December net PP&E misclassified within other assets leaves BS totals but fails roll-forward', [
  december(bs, { ppe_net_closing_vnd: add(1_000_000), ar_closing_vnd: add(-1_000_000) }),
], 1, /PASS cash_capex_payment_tie [^\n]*\nFAIL ppe_net_roll_forward .*2025-12/);
const openingArchiveDandA = amount => {
  const first = '2023-01';
  const jan = (file, fields) => [file, change(originals.get(file), first, fields)];
  const signedExpense = { depreciation_vnd: add(amount), pat_proxy_vnd: add(-amount) };
  const compensatedTb = change(change(originals.get(tb), first, { debit_vnd: add(amount) }, '6100'),
    first, { debit_vnd: add(-amount) }, '3000');
  return [
    jan(is, { ...signedExpense, ebit_proxy_vnd: add(-amount), pbt_proxy_vnd: add(-amount) }),
    jan(cf, signedExpense), jan(bs, { equity_opening_vnd: add(amount) }), [tb, compensatedTb],
  ];
};
check('January false D&A with offsetting PAT and opening equity cannot pass on unchanged cash and closing equity',
  openingArchiveDandA(100_000_000), 1,
  /FAIL archived_depreciation_source [^\n]*2023-01\/IS D&A, 2023-01\/CF D&A, 2023-01\/TB 6100/);
check('January source D&A export ties retain the existing inclusive 1 VND tolerance',
  openingArchiveDandA(1), 0, /PASS archived_depreciation_source/);
check('January source D&A export ties fail at 2 VND despite unchanged CFO',
  openingArchiveDandA(2), 1, /FAIL archived_depreciation_source [^\n]*2023-01/);
const janDepreciation = change(originals.get(tb), '2023-01', { debit_vnd: add(1_000_000) }, '6100');
check('January balanced TB-only D&A error is caught even with unchanged income statement and cash flow', [
  [tb, change(janDepreciation, '2023-01', { credit_vnd: add(1_000_000) }, '4000')],
], 1, /FAIL archived_depreciation_source [^\n]*; periods: 2023-01\/TB 6100\n/);
const novDebit = change(originals.get(tb), '2024-11', { debit_vnd: add(1_000_000) }, '6200');
check('November 2024 stale PASS cannot mask 1m of unbalanced raw debit',
  [[tb, novDebit]], 1, /FAIL trial_balance_raw_balance [^\n]*2024-11/);
const novDuplicateAccount = change(originals.get(tb), '2024-11', { account: '6300' }, '6200');
check('November 2024 row count and raw sums unchanged but one account is missing and another duplicated',
  [[tb, novDuplicateAccount]], 1,
  /FAIL trial_balance_raw_grain [^\n]*2024-11\/6300[^\n]*duplicate[^\n]*2024-11 \(missing accounts: 6200\)/);
check('December equal increases to both printed BS totals hide misstatements behind a zero balance', [
  december(bs, { total_assets_vnd: add(1_000_000), total_liabilities_equity_vnd: add(1_000_000) }),
], 1, /FAIL balance_sheet_raw_totals [^\n]*2025-12\/assets total, 2025-12\/liabilities and equity total/);
check('December reported balance accepts 1 VND and correctly signed residual', [
  december(bs, { total_assets_vnd: add(-1), balance_check_vnd: '-1' }),
], 0, /PASS balance_sheet_raw_totals/);
check('December absolute residual cannot replace the signed balance difference', [
  december(bs, { total_assets_vnd: add(-1), balance_check_vnd: '1' }),
], 1, /FAIL balance_sheet_raw_totals [^\n]*2025-12\/signed reported residual/);
check('December blank balance residual is not a verified zero', [
  december(bs, { balance_check_vnd: '' }),
], 1, /FAIL balance_sheet_raw_totals [^\n]*2025-12 \(missing or invalid signed VND amount\)/);
for (const [file, content] of originals) assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), content);

const feeToCogs = 10_000_000;
const reclassedTb = change(change(originals.get(tb), '2025-12', { debit_vnd: add(feeToCogs) }, '5000'),
  '2025-12', { debit_vnd: add(-feeToCogs) }, '5100');
check('December fee-to-COGS reclass preserves PAT and TB balance but misstates the expense source', [
  december(is, { cogs_vnd: add(feeToCogs), channel_fee_vnd: add(-feeToCogs),
    gross_profit_vnd: add(-feeToCogs), commercial_variable_costs_vnd: add(-feeToCogs),
    ebitda_project_proxy_vnd: add(-feeToCogs) }),
  [tb, reclassedTb],
], 1, /FAIL archived_income_cost_source [^\n]*2025-12\/cogs_vnd vs source[^\n]*2025-12\/TB 5000 vs source[^\n]*2025-12\/channel_fee_vnd vs source[^\n]*2025-12\/TB 5100 vs source\nPASS archived_income_cost_bridge/);
check('project EBITDA cannot use the post-channel-expense statement proxy', [
  december(is, { ebitda_project_proxy_vnd: '-1103450181' }),
], 1, /PASS archived_income_cost_source[^]*FAIL archived_income_cost_bridge [^\n]*2025-12\/ebitda_project_proxy_vnd/);
function changeZeroListingFee(value) {
  const lines = originals.get(feesSource).split(/\r?\n/);
  const header = lines[0].split(','), month = header.indexOf('month'), fee = header.indexOf('listing_fee');
  const idx = lines.findIndex(line => {
    const row = line.split(',');
    return row[month] === '2025-12-01' && row[fee] === '0';
  });
  assert.ok(idx > 0);
  const row = lines[idx].split(',');
  row[fee] = value;
  lines[idx] = row.join(',');
  return [feesSource, lines.join('\n')];
}
check('a documented numeric zero listing fee is still a source amount', [changeZeroListingFee('0.00')],
  0, /PASS archived_income_cost_source/);
check('a missing listing fee cannot stand in for that numeric zero', [changeZeroListingFee('')],
  1, /FAIL archived_income_cost_source [^\n]*commercial_costs.csv 2025-12-01[^\n]*missing or invalid signed VND: listing_fee/);
check('the established one-VND archive tolerance accepts an exactly one-VND published difference', [
  december(is, { cogs_vnd: '603520332.00' }),
], 0, /PASS archived_income_cost_source/);
check('a difference just above one VND is not permitted', [
  december(is, { cogs_vnd: '603520332.01' }),
], 1, /FAIL archived_income_cost_source [^\n]*2025-12\/cogs_vnd vs source/);


// The modeled 1% example is approved in the rehearsal but was not posted to the base exports.
const illustrativePath = 'data/accounting/journal_adjustments.csv';
const illustrative = originals.get(illustrativePath);
const changeReclass = (account, updates, text = illustrative) =>
  change(text, 'RECLASS-2025-12', updates, account);
const adjustReclassAmount = amount =>
  changeReclass('5200', { credit_vnd: amount }, changeReclass('6000', { debit_vnd: amount }));
check('illustrative balanced journal has exact independent source and remains unposted to archived P&L and TB', [],
  0, /PASS journal_double_entry[^]*PASS archived_income_trade_opex_source[^]*PASS archived_illustrative_reclass_source/);
const reversedReclass = changeReclass('5200', { debit_vnd: '285352.50', credit_vnd: '0' },
  changeReclass('6000', { debit_vnd: '0', credit_vnd: '285352.50' }));
const bothReclassLegs = /FAIL archived_illustrative_reclass_source [^\n]*2025-12\/6000[^\n]*2025-12\/5200/;
check('balanced wrong-direction journal contradicts the documented source classification',
  [[illustrativePath, reversedReclass]], 1, bothReclassLegs);
check('balanced 2% journal cannot replace the authored 1% rehearsal',
  [[illustrativePath, adjustReclassAmount('570705.00')]], 1, bothReclassLegs);
check('balanced one-cent drift is outside the explicit exact-cent journal contract',
  [[illustrativePath, adjustReclassAmount('285352.51')]], 1, bothReclassLegs);
check('balanced journal cannot mix close months under one entry ID',
  [[illustrativePath, changeReclass('5200', { period: '2025-11' })]], 1,
  /FAIL archived_illustrative_reclass_source [^\n]*invalid month or journal lines[^\n]*2025-12 \(missing reclass\)/);
check('unused debit or credit side must be numeric zero, not missing',
  [[illustrativePath, changeReclass('6000', { credit_vnd: '' })]], 1,
  /FAIL archived_illustrative_reclass_source [^\n]*2025-12\/6000/);
for (const delta of [5_000_000, -5_000_000]) {
  const tbTradeOpex = change(change(originals.get(tb), '2025-12', { debit_vnd: add(delta) }, '5200'),
    '2025-12', { debit_vnd: add(-delta) }, '6000');
  check(`December trade/OPEX reclass ${delta} VND changes contribution and project EBITDA but not PAT`, [
    december(is, { trade_spend_vnd: add(delta), commercial_variable_costs_vnd: add(delta),
      contribution_profit_vnd: add(-delta), controllable_opex_vnd: add(-delta),
      ebitda_project_proxy_vnd: add(delta) }),
    [tb, tbTradeOpex],
  ], 1, /PASS archived_income_cost_bridge[^\n]*\nFAIL archived_income_trade_opex_source [^\n]*2025-12\/trade_spend_vnd vs source[^\n]*2025-12\/TB 5200 vs source[^\n]*2025-12\/controllable_opex_vnd vs source[^\n]*2025-12\/TB 6000 vs source/);
}
function changeCostDriver(file, monthField, month, field, update, old) {
  const lines = originals.get(file).split(/\r?\n/);
  const headers = lines[0].split(','), m = headers.indexOf(monthField), c = headers.indexOf(field);
  assert.ok(m >= 0 && c >= 0);
  const i = lines.findIndex(line => {
    const row = line.split(',');
    return row[m] === month && (old === undefined || row[c] === old);
  });
  assert.ok(i > 0);
  const row = lines[i].split(',');
  row[c] = update;
  lines[i] = row.join(',');
  return [file, lines.join('\n')];
}
check('explicit numeric zero trade rebate remains valid', [
  changeCostDriver(feesSource, 'month', '2025-12-01', 'rebate', '0.00', '0'),
], 0, /PASS archived_income_trade_opex_source/);
check('missing trade rebate is not the same as a documented zero', [
  changeCostDriver(feesSource, 'month', '2025-12-01', 'rebate', '', '0'),
], 1, /FAIL archived_income_trade_opex_source [^\n]*commercial_costs.csv 2025-12-01[^\n]*missing or invalid signed VND: rebate/);
check('non-numeric VN cost-center OPEX is held', [
  changeCostDriver(opexSource, 'Period', '2025-12', 'OPEXActualVND', 'not-an-amount'),
], 1, /FAIL archived_income_trade_opex_source [^\n]*fact_opex_headcount.csv 2025-12[^\n]*missing or invalid signed VND: OPEXActualVND/);
check('true 1 VND trade-spend round allowance still passes', [
  december(is, { trade_spend_vnd: '28535251.00' }),
], 0, /PASS archived_income_trade_opex_source/);
check('1.01 VND trade-spend difference is held', [
  december(is, { trade_spend_vnd: '28535251.01' }),
], 1, /FAIL archived_income_trade_opex_source [^\n]*2025-12\/trade_spend_vnd vs source/);


const cashReclassTb = (cash, ppe) => [tb, change(change(originals.get(tb), '2025-12', { debit_vnd: cash }, '1000'),
  '2025-12', { debit_vnd: ppe }, '1500')];
check('balanced December raw TB cash-to-PP&E misclassification cannot pass cash ownership', [
  cashReclassTb(add(500_000_000), add(-500_000_000)),
], 1, /PASS trial_balance_raw_balance[^]*PASS cash_tie_controls[^\n]*\nFAIL cash_tb_closing_tie [^\n]*2025-12\/TB 1000 vs BS cash[^\n]*2025-12\/TB 1000 vs CF cash/);
check('equivalent zero debit and credit balance preserves signed negative closing cash', [
  [tb, change(originals.get(tb), '2025-12', {
    debit_vnd: '0.00', credit_vnd: '30756981747.00',
  }, '1000')],
], 0, /PASS cash_tb_closing_tie/);
check('the cash-to-TB archive tolerance accepts an exactly one-VND difference', [
  cashReclassTb(add(1), add(-1)),
], 0, /PASS cash_tb_closing_tie/);
check('the cash-to-TB archive tolerance rejects a 1.01-VND difference', [
  cashReclassTb('-30756981745.99', '3783374998.99'),
], 1, /FAIL cash_tb_closing_tie [^\n]*2025-12\/TB 1000 vs BS cash[^\n]*2025-12\/TB 1000 vs CF cash/);
check('one-VND BS and CF agreement does not hide a two-VND TB-to-BS gap', [
  cashReclassTb(add(-1), add(1)),
  december(bs, { cash_closing_vnd: add(1), total_assets_vnd: add(1), balance_check_vnd: add(1) }),
], 1, /PASS cash_tie_controls[^\n]*\nFAIL cash_tb_closing_tie [^\n]*2025-12\/TB 1000 vs BS cash\n/);


const movedToTaxTb = change(change(originals.get(tb), '2025-12', { debit_vnd: add(-10_000_000) }, '6200'),
  '2025-12', { debit_vnd: add(10_000_000) }, '6300');
check('balanced finance-expense to tax reclassification preserves PAT and cash but violates both archived bases', [
  december(is, { finance_cost_vnd: add(-10_000_000), pbt_proxy_vnd: add(10_000_000), tax_proxy_vnd: add(10_000_000) }),
  [tb, movedToTaxTb],
], 1, /PASS cash_cfo_composition[^]*FAIL archived_finance_expense_source [^\n]*2025-12\/finance_cost_vnd vs source[^\n]*2025-12\/TB 6200 vs source\nFAIL archived_below_ebit_bridge [^\n]*2025-12\/tax_proxy_vnd[^\n]*2025-12\/TB 6300/);
const debtExpenseInput = 'data/operating_inputs/debt.csv';
check('missing archived facility interest expense holds only its source attribution, not repayment math', [
  changeCostDriver(debtExpenseInput, 'month', '2025-12-01', 'interest_expense', ''),
], 1, /PASS debt_export_gross_cash_ties[^\n]*\nFAIL archived_finance_expense_source [^\n]*2025-12\/[^\n]*missing or invalid interest_expense\nPASS archived_below_ebit_bridge/);
function addCents(delta) {
  return value => {
    const [, sign, whole, fraction = ''] = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
    const cents = (sign ? -1n : 1n) * (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))) + delta;
    const magnitude = cents < 0n ? -cents : cents;
    return `${cents < 0n ? '-' : ''}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, '0')}`;
  };
}
const extraRevenue = 1_200_000_000;
const modeledTax = 1_069_538_040n; // VND10,695,380.40 on PBT VND53,476,902.00.
const deltaPat = BigInt(extraRevenue) * 100n - modeledTax;
const salesLines = originals.get(salesSource).split(/\r?\n/);
const salesHead = salesLines[0].split(','), sourceMonth = salesHead.indexOf('month');
const syntheticSale = salesLines.findIndex(line => line.split(',')[sourceMonth] === '2025-12-01');
assert.ok(syntheticSale > 0);
const sale = salesLines[syntheticSale].split(',');
for (const field of ['gross_sales', 'net_sales']) {
  const col = salesHead.indexOf(field);
  sale[col] = add(extraRevenue)(sale[col]);
}
salesLines[syntheticSale] = sale.join(',');
const positivePnl = {
  ...Object.fromEntries(['gross_sales_vnd', 'net_revenue_vnd', 'gross_profit_vnd', 'contribution_profit_vnd',
    'ebitda_project_proxy_vnd', 'ebitda_statement_proxy_vnd', 'ebit_proxy_vnd', 'pbt_proxy_vnd'].map(field => [field, add(extraRevenue)])),
  tax_proxy_vnd: addCents(modeledTax), pat_proxy_vnd: addCents(deltaPat),
};
const positiveTb = change(change(change(originals.get(tb), '2025-12', { debit_vnd: addCents(deltaPat) }, '1000'),
  '2025-12', { credit_vnd: add(extraRevenue) }, '4000'), '2025-12', { debit_vnd: addCents(modeledTax) }, '6300');
const positiveInputs = [
  [salesSource, salesLines.join('\n')], december(is, positivePnl), [tb, positiveTb],
  december(cf, Object.fromEntries(['pat_proxy_vnd', 'cfo_vnd', 'pre_financing_fcf_vnd',
    'net_cash_change_vnd', 'cash_closing_vnd'].map(field => [field, addCents(deltaPat)]))),
  december(bs, Object.fromEntries(['cash_closing_vnd', 'equity_closing_vnd', 'total_assets_vnd',
    'total_liabilities_equity_vnd'].map(field => [field, addCents(deltaPat)]))),
];
check('synthetic positive PBT releases only after its modeled 20% tax, PAT and cash roll', positiveInputs, 0,
  /PASS archived_finance_expense_source[^\n]*\nPASS archived_below_ebit_bridge/);
check('a taxable modeled PBT cannot be assigned a zero tax proxy', [
  ...positiveInputs, december(is, { ...positivePnl, tax_proxy_vnd: '0.00' }),
], 1, /FAIL archived_below_ebit_bridge [^\n]*2025-12\/tax_proxy_vnd/);

console.log(`${count}/${count} archived cash validator fixtures passed; source exports unchanged.`);
