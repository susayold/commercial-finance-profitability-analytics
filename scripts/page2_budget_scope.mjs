// Page 2 uses the archived FY2025 simulated VN budget contract, not every planning vintage.
const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}-01`);
const monthSet = new Set(months);
const keysPerMonth = 60;
const fail = message => { throw new Error(`Page 2 FY2025 BUDGET/FY_BASE: ${message}`); };
const isToken = value => typeof value === 'string' && value !== '' && value.trim() === value;
const isVnd = value => typeof value === 'string' &&
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value));
const isFY25 = row => row.MonthStart?.startsWith('2025-');
function keyFor(row, source) {
  const label = [row.MonthStart, row.SKUKey, row.ChannelKey].join('/');
  if (!monthSet.has(row.MonthStart) || !isToken(row.SKUKey) || !isToken(row.ChannelKey)) {
    fail(`${source}: invalid month/SKU/channel ${label}`);
  }
  return JSON.stringify([row.MonthStart, row.SKUKey, row.ChannelKey]);
}

export function selectPage2Budget(budgetRows, salesRows) {
  const actualKeys = new Set();
  for (const row of salesRows.filter(isFY25)) {
    if (row.CompanyKey !== 'VN') fail('sales scope is not VN');
    actualKeys.add(keyFor(row, 'fact_sales.csv'));
  }
  const approved = [];
  const seen = new Set();
  const counts = new Map(months.map(month => [month, 0]));
  for (const row of budgetRows.filter(isFY25)) {
    if (!isToken(row.ScenarioKey) || !isToken(row.ForecastVersionKey)) {
      fail(`fact_budget.csv: blank or padded scenario/version at ${row.MonthStart}`);
    }
    // Additional scenarios or vintages are legal, but do not belong to the approved comparator.
    if (row.ScenarioKey !== 'BUDGET' || row.ForecastVersionKey !== 'FY_BASE') continue;
    const key = keyFor(row, 'fact_budget.csv');
    if (seen.has(key)) fail(`duplicate approved key ${key}`);
    if (!actualKeys.has(key)) fail(`approved key has no FY2025 VN actual match ${key}`);
    if (!isVnd(row.BudgetRevenueVND) || !isVnd(row.BudgetCOGSVND)) {
      fail(`blank or invalid revenue/COGS for ${key}`);
    }
    seen.add(key);
    counts.set(row.MonthStart, counts.get(row.MonthStart) + 1);
    approved.push(row);
  }
  for (const key of actualKeys) {
    if (!seen.has(key)) fail(`FY2025 VN actual key has no approved budget match ${key}`);
  }
  for (const [month, count] of counts) {
    if (count !== keysPerMonth) fail(`${month}: archived scope requires ${keysPerMonth} approved keys, found ${count}`);
  }
  return approved;
}
