// The finance release validates the cash waterfall on this same controlled synthetic tape.
// Tie the display slice to the published chart before quoting facility-specific figures.
const amountFields = [
  'opening_cash', 'operating_cash_flow', 'capex', 'working_capital_cash_use', 'interest', 'principal',
  'min_cash_policy', 'revolver_limit', 'opening_revolver', 'revolver_draw', 'ending_cash',
  'closing_revolver', 'liquidity_headroom',
] as const;
const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
const monthKeys = new Set(months.map(month => `${month}-01`));
export const utilizationThreshold = 80;

type ChartPoint = { scenario: string; month: string; endingCash: number; minCashPolicy: number; revolverDraw: number; headroom: number };
type Amounts = Record<typeof amountFields[number], number>;

function hundredths(raw: string) {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.replace(/^-/, '').split('.');
  const cents = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (raw.startsWith('-') ? -1 : 1);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function downsideFacilityNotes(csv: string, chart: readonly ChartPoint[]) {
  // This fixture uses flat CSV; reject schema drift rather than guessing fields.
  const [first, ...lines] = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  const columns = first.split(',');
  const index = Object.fromEntries(columns.map((field, i) => [field, i]));
  if (new Set(columns).size !== columns.length || !['scenario', 'month', ...amountFields.map(field => `${field}_vnd_mn`)]
      .every(field => Object.hasOwn(index, field))) return null;
  const keys = new Set<string>();
  const downside = new Map<string, Amounts>();
  for (const line of lines) {
    const cells = line.split(',');
    const scenario = cells[index.scenario], month = cells[index.month], key = `${scenario}/${month}`;
    if (cells.length !== columns.length || (scenario !== 'BASE' && scenario !== 'DOWNSIDE') || !monthKeys.has(month) || keys.has(key)) return null;
    keys.add(key);
    if (scenario !== 'DOWNSIDE') continue;
    const amounts = {} as Amounts;
    for (const field of amountFields) {
      const amount = hundredths(cells[index[`${field}_vnd_mn`]]);
      if (amount === null) return null;
      amounts[field] = amount;
    }
    if (amounts.revolver_limit < 0) return null;
    downside.set(month.slice(0, 7), amounts);
  }
  if (!Array.isArray(chart)) return null;
  const points = chart.filter(point => point?.scenario === 'Downside');
  const byMonth = new Map(points.map(point => [point.month, point]));
  if (keys.size !== 24 || downside.size !== 12 || points.length !== 12 || byMonth.size !== 12) return null;

  let firstUsage: { month: string; percent: number } | null = null;
  let firstBreach: { month: string; openingCapacityM: number; cashNeedM: number; drawM: number; gapM: number } | null = null;
  let usageMonths = 0;
  for (const month of months) {
    const row = downside.get(month), point = byMonth.get(month);
    if (!row || !point || point.endingCash !== row.ending_cash / 100 || point.minCashPolicy !== row.min_cash_policy / 100 ||
        point.revolverDraw !== row.revolver_draw / 100 || point.headroom !== row.liquidity_headroom / 100) return null;
    if (row.revolver_limit > 0) {
      usageMonths++;
      if (!firstUsage && row.closing_revolver * 100 > row.revolver_limit * utilizationThreshold) {
        firstUsage = { month, percent: 100 * row.closing_revolver / row.revolver_limit };
      }
    }
    const gap = row.min_cash_policy - row.ending_cash;
    if (!firstBreach && gap > 0) {
      const preDrawCash = row.opening_cash + row.operating_cash_flow - row.capex - row.working_capital_cash_use - row.interest - row.principal;
      firstBreach = {
        month, openingCapacityM: Math.max(0, row.revolver_limit - row.opening_revolver) / 100,
        cashNeedM: Math.max(0, row.min_cash_policy - preDrawCash) / 100, drawM: row.revolver_draw / 100, gapM: gap / 100,
      };
    }
  }
  return { firstUsage, firstBreach, usageMonths };
}
