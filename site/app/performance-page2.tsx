'use client';
import ManagementConclusion from './finance-conclusions';

import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, CheckCircle2, CircleDollarSign, Database, FileCheck2, Gauge, ShieldCheck, Target, WalletCards, XCircle } from 'lucide-react';
import page2Data from '../data/generated/page2-performance.json';

const one = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 0 });
const pct = (value: number | null | undefined) => value == null ? '—' : `${one(value)}%`;
const signed = (value: number | null | undefined, suffix = '') => value == null ? '—' : `${value >= 0 ? '+' : ''}${one(value)}${suffix}`;
const signedPct = (value: number | null | undefined) => value == null ? '—' : `${value >= 0 ? '+' : ''}${one(value)}%`;
const variance = (actual: number | null | undefined, comparator: number | null | undefined) => comparator == null || comparator === 0 || actual == null ? null : actual - comparator;
const variancePct = (actual: number | null | undefined, comparator: number | null | undefined) => comparator == null || comparator === 0 || actual == null ? null : (actual - comparator) / Math.abs(comparator) * 100;

type TrendMetric = 'revenue' | 'grossMargin' | 'ebitdaProxyMargin';
const months = page2Data.monthly;
const canonical = page2Data.canonical;
const annualActual = { revenue: page2Data.totals.actualRevenue, grossProfit: page2Data.totals.actualGrossProfit, grossMargin: page2Data.totals.actualGrossProfit / page2Data.totals.actualRevenue * 100, opex: page2Data.totals.opexActual, ebitdaProxy: page2Data.totals.actualGrossProfit - page2Data.totals.opexActual, contribution: page2Data.totals.actualContribution, contributionMargin: page2Data.totals.actualContribution / page2Data.totals.actualRevenue * 100 };
const annualBudget = { revenue: page2Data.totals.budgetRevenue, grossProfit: months.reduce((sum, row) => sum + row.budget.grossProfit, 0), grossMargin: months.reduce((sum, row) => sum + row.budget.grossProfit, 0) / page2Data.totals.budgetRevenue * 100 };
const annualForecast = { revenue: page2Data.totals.forecastRevenue, grossProfit: months.reduce((sum, row) => sum + row.forecast.grossProfit, 0), grossMargin: months.reduce((sum, row) => sum + row.forecast.grossProfit, 0) / page2Data.totals.forecastRevenue * 100 };
const annualPrior = { revenue: page2Data.totals.priorRevenue, grossProfit: months.reduce((sum, row) => sum + row.priorYear.grossProfit, 0), grossMargin: months.reduce((sum, row) => sum + row.priorYear.grossProfit, 0) / page2Data.totals.priorRevenue * 100 };

function Context() { const items = [['Period', 'FY2025'], ['View', 'Management P&L'], ['Data type', 'Simulated / Derived'], ['Currency', 'VND bn'], ['Comparators', 'Budget / Forecast / PY'], ['EBITDA', 'Management Proxy']]; return <div className="perf2-context">{items.map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}</div>; }
function Hero() { return <section className="perf2-hero"><div><span className="perf2-eyebrow">FINANCIAL PERFORMANCE &amp; P&amp;L</span><h1>From topline to earnings,<br />gross margin and controllable cost<br />determine the quality of the result.</h1><p>FY2025 management P&amp;L review — tracing revenue through COGS, gross profit and controllable OPEX, then reconciling performance against plan, forecast and prior-year operating drivers.</p><div className="perf2-hero-links"><a href="#executive">← Back to Executive Report</a><a href="#commercial">View Commercial Performance →</a></div></div><aside className="perf2-recon"><span><Database size={18} /> P&amp;L RECONCILIATION</span><dl><div><dt>Net Revenue</dt><dd>{one(canonical.revenue)}</dd></div><div><dt>COGS</dt><dd>({one(canonical.cogs)})</dd></div><div><dt>Gross Profit</dt><dd>{one(canonical.grossProfit)}</dd></div><div><dt>Controllable OPEX</dt><dd>({one(canonical.opex)})</dd></div><div className="total"><dt>EBITDA Proxy</dt><dd>{one(canonical.ebitdaProxy)}</dd></div></dl><small>VND bn · FY2025 Base</small><p>EBITDA Proxy is a management measure, not statutory EBITDA.</p></aside></section>; }
function Heading({ number, children, note }: { number: string; children: React.ReactNode; note?: string }) { return <div className="perf2-heading"><span>{number}</span><div><h2>{children}</h2>{note && <p>{note}</p>}</div></div>; }

function PnlSnapshot() { const rows: Array<[string, string, string, string, string]> = [['Net Revenue', one(canonical.revenue), '100.0%', 'Operating base', 'positive'], ['COGS', `(${one(canonical.cogs)})`, `${one(canonical.cogs / canonical.revenue * 100)}%`, 'Direct product cost', 'negative'], ['Gross Profit', one(canonical.grossProfit), `${one(canonical.grossProfit / canonical.revenue * 100)}%`, 'Revenue − COGS', 'positive'], ['Controllable OPEX', `(${one(canonical.opex)})`, `${one(canonical.opex / canonical.revenue * 100)}%`, 'Selling, G&A, R&D and other OPEX', 'negative'], ['EBITDA Proxy', one(canonical.ebitdaProxy), `${one(canonical.ebitdaProxy / canonical.revenue * 100)}%`, 'Gross Profit − Controllable OPEX', 'positive']]; return <div className="perf2-snapshot-grid"><div className="perf2-pnl-card"><h3>MANAGEMENT P&amp;L <span>FY2025 BASE</span></h3><table><thead><tr><th scope="col">Line item</th><th scope="col">Value</th><th scope="col">% Revenue</th><th scope="col">Comment</th></tr></thead><tbody>{rows.map(([label, value, margin, comment, tone]) => <tr key={label} className={label === 'Gross Profit' || label === 'EBITDA Proxy' ? 'emphasis' : ''}><th scope="row">{label}</th><td className={tone}>{value}</td><td>{margin}</td><td>{comment}</td></tr>)}</tbody></table><div className="perf2-commercial-lens"><span>COMMERCIAL LENS</span><b>Commercial Contribution</b><strong>{one(canonical.contribution)} <em>bn</em></strong><b>Contribution Margin</b><strong>{one(canonical.contribution / canonical.revenue * 100)}%</strong></div></div><div className="perf2-margin-card"><h3>Margin Conversion</h3><p>FY2025 Base converts {one(canonical.grossProfit / canonical.revenue * 100)}% gross margin into a {one(canonical.ebitdaProxy / canonical.revenue * 100)}% EBITDA proxy margin after controllable OPEX.</p><div className="perf2-ladder"><div><span>Revenue margin</span><b>100.0%</b><i style={{ width: '100%' }} /></div><div><span>Gross margin</span><b>{one(canonical.grossProfit / canonical.revenue * 100)}%</b><i style={{ width: `${canonical.grossProfit / canonical.revenue * 100}%` }} /></div><div><span>EBITDA Proxy margin</span><b>{one(canonical.ebitdaProxy / canonical.revenue * 100)}%</b><i style={{ width: `${canonical.ebitdaProxy / canonical.revenue * 100}%` }} /></div></div><div className="perf2-parallel"><Target size={20} /><span>Parallel commercial lens</span><strong>{one(canonical.contribution / canonical.revenue * 100)}% contribution margin</strong></div></div></div>; }

function ComparatorVariance({ actual, comparator, rate, highlight = false }: { actual: number; comparator?: number | null; rate: boolean; highlight?: boolean }) {
  if (rate) {
    // A true 0% comparator still supports a percentage-point comparison.
    const delta = Number.isFinite(actual) && typeof comparator === 'number' && Number.isFinite(comparator) ? actual - comparator : null;
    const visible = delta != null && Math.abs(delta) >= 0.005;
    const label = delta == null ? '—' : delta === 0 ? '0.00 pp' : !visible ? '≈0.00 pp' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(2)} pp`;
    return <td className={highlight && visible && delta != null && delta > 0 ? 'favourable' : undefined} title={delta == null ? undefined : 'Percentage-point change from unrounded margins'}>{label}</td>;
  }
  const delta = variance(actual, comparator);
  return <td className={highlight ? (delta != null && delta >= 0 ? 'favourable' : '') : undefined}>{signed(delta)}<small>{signedPct(variancePct(actual, comparator))}</small></td>;
}

function ComparatorTable() { const rows: Array<{ label: string; actual: number; budget?: number | null; forecast?: number | null; prior?: number | null; format?: (v: number | null) => string }> = [
  { label: 'Net Revenue', actual: annualActual.revenue, budget: annualBudget.revenue, forecast: annualForecast.revenue, prior: annualPrior.revenue },
  { label: 'Gross Profit', actual: annualActual.grossProfit, budget: annualBudget.grossProfit, forecast: annualForecast.grossProfit, prior: annualPrior.grossProfit },
  { label: 'Gross Margin', actual: annualActual.grossMargin, budget: annualBudget.grossMargin, forecast: annualForecast.grossMargin, prior: annualPrior.grossMargin, format: pct },
  { label: 'Commercial Contribution', actual: annualActual.contribution, budget: null, forecast: null, prior: null },
  { label: 'Contribution Margin', actual: annualActual.contributionMargin, budget: null, forecast: null, prior: null, format: pct },
  { label: 'EBITDA Proxy*', actual: annualActual.ebitdaProxy, budget: null, forecast: null, prior: null },
  { label: 'EBITDA Proxy Margin*', actual: annualActual.ebitdaProxy / annualActual.revenue * 100, budget: null, forecast: null, prior: null, format: pct },
];
  const render = (value: number | null | undefined, format?: (v: number | null) => string) => value == null || (format && !Number.isFinite(value)) ? '—' : format ? format(value) : one(value);
  return <div className="perf2-comparator"><div className="perf2-legend"><span><i className="dot actual" />Actual (Simulated)</span><span><i className="dot budget" />Budget</span><span><i className="dot forecast" />Forecast</span><span><i className="dot prior" />Prior Year</span></div><div className="perf2-comparator-note">Actual values are simulated management-close observations. Budget and forecast are synthetic ledger comparators; this comparator layer is separate from the canonical FY2025 Base scenario and is not live company forecast-accuracy evidence.</div><div className="perf2-table-scroll"><table><thead><tr><th scope="col">Metric</th><th scope="col">Actual<br /><small>(Simulated)</small></th><th scope="col">Budget</th><th scope="col">Var.</th><th scope="col">Forecast</th><th scope="col">Var.</th><th scope="col">Prior Year</th><th scope="col">Var.</th></tr></thead><tbody>{rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th><td>{render(row.actual, row.format)}</td><td>{render(row.budget, row.format)}</td><ComparatorVariance actual={row.actual} comparator={row.budget} rate={Boolean(row.format)} highlight /><td>{render(row.forecast, row.format)}</td><ComparatorVariance actual={row.actual} comparator={row.forecast} rate={Boolean(row.format)} /><td>{render(row.prior, row.format)}</td><ComparatorVariance actual={row.actual} comparator={row.prior} rate={Boolean(row.format)} /></tr>)}</tbody></table></div><small className="perf2-footnote">* EBITDA Proxy is a management measure, not statutory EBITDA. Missing comparator cells are shown as — and are not treated as zero.</small></div>; }

function TrendChart() {
  const [metric, setMetric] = useState<TrendMetric>('revenue');
  const [index, setIndex] = useState(months.length - 1);
  const [showBudget, setShowBudget] = useState(true);
  const [showForecast, setShowForecast] = useState(false);
  const [showPrior, setShowPrior] = useState(false);
  const comparatorsAvailable = metric !== 'ebitdaProxyMargin';
  const finite = (value: number | null) => Number.isFinite(value) ? value : null;
  const margin = (profit: number, revenue: number) => revenue > 0 ? finite(profit / revenue * 100) : null;
  const values = months.map(({ actual }) => metric === 'revenue' ? finite(actual.revenue)
    : metric === 'grossMargin' ? (actual.revenue > 0 ? finite(actual.grossMargin) : null)
    : margin(actual.ebitdaProxy, actual.revenue));
  const series = [
    { key: 'actual', label: 'Sim Actual', values },
    ...(comparatorsAvailable && showBudget ? [{ key: 'budget', label: 'Budget',
      values: months.map(({ budget }) => metric === 'revenue' ? finite(budget.revenue) : margin(budget.grossProfit, budget.revenue)) }] : []),
    ...(comparatorsAvailable && showForecast ? [{ key: 'forecast', label: 'Forecast',
      values: months.map(({ forecast }) => metric === 'revenue' ? finite(forecast.revenue) : margin(forecast.grossProfit, forecast.revenue)) }] : []),
    ...(comparatorsAvailable && showPrior ? [{ key: 'prior', label: 'Prior Year',
      values: months.map(({ priorYear }) => metric === 'revenue' ? finite(priorYear.revenue)
        : priorYear.revenue > 0 ? finite(priorYear.grossMargin) : null) }] : []),
  ];
  const visible = series.flatMap(item => item.values).filter((value): value is number => value !== null);
  const low = visible.length ? Math.min(...visible) : 0;
  const high = visible.length ? Math.max(...visible) : 0;
  // Give every visible series the same axis; hiding a comparator may restore a narrower scale.
  const min = metric === 'revenue' ? Math.min(0, low) : low < 0 ? low * 1.2 : low * .8;
  const max = Math.max(0, high * 1.15);
  const x = (i: number) => 38 + i * 62;
  const y = (value: number) => 205 - ((value - min) / (max - min || 1)) * 155;
  const gaps = series.flatMap(item => item.values.flatMap((value, i) =>
    value === null ? [`${item.label} · ${months[i].label}`] : []));
  const segments = (points: (number | null)[]) => {
    const lines: [number, number][][] = [];
    let line: [number, number][] = [];
    for (const [i, value] of points.entries()) {
      if (value === null) {
        if (line.length) lines.push(line);
        line = [];
      } else line.push([x(i), y(value)]);
    }
    if (line.length) lines.push(line);
    return lines;
  };
  return <div className="perf2-trend">
    <div className="perf2-trend-toolbar"><div>
      <button className={metric === 'revenue' ? 'active' : ''} onClick={() => setMetric('revenue')}>Revenue</button>
      <button className={metric === 'grossMargin' ? 'active' : ''} onClick={() => setMetric('grossMargin')}>Gross Margin</button>
      <button className={metric === 'ebitdaProxyMargin' ? 'active' : ''} onClick={() => setMetric('ebitdaProxyMargin')}>EBITDA Proxy Margin</button>
    </div>{comparatorsAvailable && <div>
      <button className={showBudget ? 'selected' : ''} onClick={() => setShowBudget(!showBudget)}>Budget</button>
      <button className={showForecast ? 'selected' : ''} onClick={() => setShowForecast(!showForecast)}>Forecast</button>
      <button className={showPrior ? 'selected' : ''} onClick={() => setShowPrior(!showPrior)}>PY</button>
    </div>}</div>
    {!comparatorsAvailable && <p className="perf2-comparator-note">Simulated Actual only: gross profit less detailed OPEX, divided by net revenue. No EBITDA proxy margin comparators are available. Detailed-to-core OPEX reconciliation: {page2Data.opexControls.status}.</p>}
    <div className="perf2-chart-legend">
      {series.map(item => <span key={item.key}><i className={`line ${item.key}`} />{item.label}</span>)}
      <strong><label>Inspect month · Sim Actual <select value={index} onChange={(event) => setIndex(Number(event.currentTarget.value))}>
        {months.map((row, i) => {
          const value = values[i];
          return <option key={row.month} value={i}>{row.label} · {value === null ? 'Unavailable' : metric === 'revenue' ? `VND ${one(value)} bn` : pct(value)}</option>;
        })}
      </select></label></strong>
    </div>
    <svg viewBox="0 0 780 250" role="img" aria-label="FY2025 monthly financial trend">
      {[45, 98, 151, 205].map(gy => <line key={gy} x1="38" x2="742" y1={gy} y2={gy} className="perf2-grid" />)}
      {values.map((value, i) => value === null ? null : <rect key={months[i].month} x={x(i) - 13} y={y(value)} width="26" height={205 - y(value)} className="perf2-bar" rx="3" onMouseEnter={() => setIndex(i)} />)}
      {series.map(item => segments(item.values).map((line, i) => line.length === 1
        ? <circle key={`${item.key}-${i}`} cx={line[0][0]} cy={line[0][1]} r="3" className={`perf2-line ${item.key}`} fill="none" />
        : <polyline key={`${item.key}-${i}`} points={line.map(pair => pair.join(',')).join(' ')} className={`perf2-line ${item.key}`} fill="none" />))}
      {months.map((row, i) => <text key={row.month} x={x(i)} y="232" className="perf2-axis" textAnchor="middle">{row.label}</text>)}
    </svg>
    {gaps.length > 0 && <p className="perf2-comparator-note">Unavailable, not plotted: {gaps.join(', ')}. A zero revenue denominator does not mean a zero margin.</p>}
    <div className="perf2-runrate"><span>Trailing 3M revenue run-rate <b>{one(months.slice(-3).reduce((sum, row) => sum + row.actual.revenue, 0) / 3)} bn / month</b></span><span>Peak month <b>{months.reduce((peak, row) => row.actual.revenue > peak.actual.revenue ? row : peak, months[0]).label}</b></span><span>Sim Actual = simulated management-close data</span></div>
  </div>;
}

function performancePvmChain() {
  const monthly = page2Data.pvm;
  const keys = ['PRICE', 'VOLUME', 'MIX_RESIDUAL', 'NEW_DISCONTINUED', 'GTN_LEAKAGE'];
  if (monthly.length !== 12) return null;
  // Source values are rounded to six decimals in VND bn, i.e. VND 1,000.
  const displayThousands = (bn: number) => {
    if (!Number.isFinite(bn)) return null;
    const scaled = bn * 1_000_000;
    const rounded = Math.round(scaled);
    return Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) < 0.000001 ? rounded : null;
  };
  const totals = new Map(keys.map(key => [key, 0]));
  let start: number | null = null;
  let end: number | null = null;
  for (const [index, month] of monthly.entries()) {
    if (month?.month !== `2025-${String(index + 1).padStart(2, '0')}` ||
        !Array.isArray(month.components) || month.components.length !== keys.length) return null;
    const base = displayThousands(month.baseRevenue);
    const current = displayThousands(month.currentRevenue);
    const delta = displayThousands(month.delta);
    if (base === null || current === null || delta === null || base < 0 || current < 0 ||
        (end !== null && base !== end) || Math.abs(current - base - delta) > 1) return null;
    start ??= base;
    end = current;
    const seen = new Set<string>();
    let subtotal = 0;
    for (const row of month.components) {
      const amount = displayThousands(row?.amount);
      if (!row || !totals.has(row.component) || seen.has(row.component) || amount === null) return null;
      seen.add(row.component);
      totals.set(row.component, (totals.get(row.component) ?? 0) + amount);
      subtotal += amount;
    }
    // Five rounded driver amounts plus the rounded monthly change: at most 3 display units.
    if (Math.abs(subtotal - delta) > 3) return null;
  }
  if (start === null || end === null) return null;
  const drivers = [...totals].map(([key, value]) => ({ key, value }));
  const total = drivers.reduce((sum, driver) => sum + driver.value, 0);
  const change = end - start;
  const rounding = total - change;
  // Up to half one display unit for each of 12 × 5 source driver totals and the two end values.
  if (Math.abs(rounding) > (monthly.length * keys.length + 2) / 2) return null;
  return { start, end, drivers, total, change, rounding };
}
function pvmMoney(thousands: number, signed = false) {
  return `${signed && thousands >= 0 ? '+' : ''}${(thousands / 1000).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
}
function PvmBridge() {
  const chain = performancePvmChain();
  if (!chain) return <p>Chained monthly revenue bridge unavailable. Verify all 12 linked periods and driver amounts before using this attribution.</p>;
  const labels: Record<string, string> = { PRICE: 'Net price at base units', VOLUME: 'Volume at base net price', MIX_RESIDUAL: 'Price × volume interaction', NEW_DISCONTINUED: 'New / discontinued', GTN_LEAKAGE: 'GTN (not isolated)' };
  const max = Math.max(...chain.drivers.map(({ value }) => Math.abs(value)), 1);
  return <div className="perf2-pvm-grid">
    <div className="perf2-waterfall">
      <div className="perf2-waterfall-start"><span>Dec 2024 Net Revenue</span><b>{pvmMoney(chain.start)}</b></div>
      {chain.drivers.map(({ key, value }) => <div key={key} className={value < 0 ? 'down' : 'up'}><span>{labels[key] ?? key}</span><i style={{ height: `${Math.max(9, Math.abs(value) / max * 90)}px` }} /><b>{pvmMoney(value, true)}</b></div>)}
      <div className="perf2-waterfall-end"><span>Dec 2025 Net Revenue</span><b>{pvmMoney(chain.end)}</b></div>
    </div>
    <div className="perf2-pvm-detail">
      <h3>Chained revenue drivers · VND m</h3>
      <p>How did net revenue change from Dec 2024 to Dec 2025? These are 12 month-to-prior-month bridges from <code>fact_pvm_bridge.csv</code>, not a comparison of full-year totals.</p>
      {chain.drivers.map(({ key, value }) => <div key={key}><span>{labels[key] ?? key}</span><strong className={value < 0 ? 'negative' : 'positive'}>{pvmMoney(value, true)}</strong><small>PROXY_DERIVED</small></div>)}
      <div className="reconciled"><CheckCircle2 size={17} /> Driver total {pvmMoney(chain.total, true)}m · Endpoint change {pvmMoney(chain.change, true)}m · {chain.rounding === 0 ? 'reconciles' : `reconciles within display rounding (drivers minus endpoint change: ${pvmMoney(chain.rounding, true)}m)`}</div>
      <p>Net price is after gross-to-net deductions. The price × volume interaction is not a separately measured portfolio mix effect.</p>
    </div>
  </div>;
}

function OpexSection() { const max = Math.max(...page2Data.opexByCostCenter.map((row) => row.actual)); return <div className="perf2-opex-grid"><div className="perf2-opex-bars"><h3>OPEX by Cost Center · FY2025</h3>{page2Data.opexByCostCenter.map((row) => <div key={row.name}><span>{row.name}</span><i><b style={{ width: `${row.actual / max * 100}%` }} /></i><strong>{one(row.actual)}</strong></div>)}<p>VND bn · sourced from <code>fact_opex_headcount.csv</code></p></div><div className="perf2-opex-mix"><h3>OPEX composition</h3>{page2Data.opexByCategory.map((row) => <div key={row.name}><span>{row.name}</span><b>{one(row.actual)} bn</b><i style={{ width: `${row.actual / page2Data.opexControls.detailTotal * 100}%` }} /></div>)}<div className="perf2-opex-headcount"><span>Dec closing headcount<br /><small>Dec average: {one(page2Data.monthly.at(-1)?.actual.headcount)}</small></span><b>{whole(page2Data.monthly.at(-1)?.actual.headcountClose)}</b><span>People cost share</span><b>{one((page2Data.opexByCategory[0].actual + page2Data.opexByCategory[1].actual + page2Data.opexByCategory[2].actual) / page2Data.opexControls.detailTotal * 100)}%</b></div><div className="perf2-opex-warning"><XCircle size={17} /> OPEX detail reconciliation {page2Data.opexControls.status}: {one(page2Data.opexControls.detailTotal)} vs canonical {one(page2Data.opexControls.canonicalTotal)} bn (Δ {signed(page2Data.opexControls.reconciliationDelta)}). No silent forcing applied.</div></div></div>; }

function Commentary() { const items = [{ icon: ArrowUpRight, title: 'Revenue variance vs budget', value: signed(variance(annualActual.revenue, annualBudget.revenue), ' bn'), body: 'Rebuild the matched month × SKU × channel bridge for the displayed comparison before assigning a driver. In the archived FY2025 example, −2.832bn came from net revenue per unit and −1.659bn from volume; budget units were 2% higher at every key, leaving mix unchanged. This archived split is not recalculated here and is separate from the December-to-December bridge.', owner: 'Commercial Finance', evidence: 'SIMULATED' }, { icon: ArrowUpRight, title: 'Gross margin conversion', value: pct(annualActual.grossMargin), body: 'Actual gross margin remains a separate conversion lens before controllable OPEX.', owner: 'Finance Control', evidence: 'DERIVED' }, { icon: ArrowDownRight, title: 'OPEX reconciliation gate', value: `${one(page2Data.opexControls.reconciliationDelta)} bn`, body: 'Reconcile accounts, timing and scope before treating modeled OPEX as tied. The separate live forecast gate requires an approved pre-close frozen forecast and matched post-close actuals.', owner: 'FP&A / Data Owner', evidence: 'SIMULATED' }, { icon: Target, title: 'Commercial contribution', value: `${one(canonical.contribution)} bn`, body: 'Contribution is shown as a parallel commercial lens, not inserted into EBITDA Proxy arithmetic.', owner: 'Commercial Finance', evidence: 'PROXY_DERIVED' }]; return <div className="perf2-commentary">{items.map(({ icon: Icon, title, value, body, owner, evidence }) => <article key={title}><Icon /><div><strong>{title}</strong><b>{value}</b><p>{body}</p><small>Owner: {owner} · Data: {evidence}</small></div></article>)}</div>; }

function Takeaway() { const questions = [['Which channels and promotions create economic value?', 'Commercial'], ['Which customers destroy value after working-capital cost?', 'Profitability'], ['Where should standard costing explain the margin gap?', 'Costing']]; return <div className="perf2-takeaway-grid"><article className="perf2-takeaway"><CheckCircle2 /><p>FY2025 Base generates VND {one(canonical.revenue)}bn of revenue, VND {one(canonical.grossProfit)}bn of gross profit and VND {one(canonical.ebitdaProxy)}bn of EBITDA proxy.</p><p>The Base case converts {one(canonical.grossProfit / canonical.revenue * 100)}% gross margin into a {one(canonical.ebitdaProxy / canonical.revenue * 100)}% EBITDA proxy margin after controllable OPEX.</p><p>Commercial contribution is VND {one(canonical.contribution)}bn, or {one(canonical.contribution / canonical.revenue * 100)}% of revenue, and is presented as a parallel commercial lens.</p></article><div className="perf2-next"><h3>Next questions</h3>{questions.map(([question, link]) => <a key={link} href={`#${link.toLowerCase()}`}><span>{question}</span><b>{link} <ArrowRight size={14} /></b></a>)}</div></div>; }

export default function PerformancePageTwo() { return <div className="perf2-page"><Hero /><Context /><main className="perf2-main"><section><Heading number="1">Management P&amp;L Snapshot</Heading><PnlSnapshot /></section><section><Heading number="2" note="Actual values are simulated management-close observations. Budget and forecast are synthetic ledger comparators; this comparator layer is separate from the canonical FY2025 Base scenario and is not live company forecast-accuracy evidence.">Performance vs Plan, Forecast &amp; Prior Year</Heading><ComparatorTable /></section><section><Heading number="3" note="Monthly revenue, gross margin and controllable-cost conversion show whether the FY result is stable or concentrated in specific periods.">Monthly Trend &amp; Run-Rate</Heading><TrendChart /></section><section><Heading number="4" note="Dec 2024 to Dec 2025 · VND million">Revenue Driver Bridge</Heading><PvmBridge /></section><section><Heading number="5" note="Canonical FY2025 Base scenario, not simulated Actual (see Section 2). Page 5 is a separate costing rehearsal.">Gross Margin &amp; Cost Conversion</Heading><div className="perf2-cost-conversion"><div><span>COGS rate</span><strong>{one(canonical.cogs / canonical.revenue * 100)}%</strong><p>COGS {one(canonical.cogs)}bn on net revenue {one(canonical.revenue)}bn.</p></div><div><span>Gross margin</span><strong>{one(canonical.grossProfit / canonical.revenue * 100)}%</strong><p>Gross profit is the bridge to controllable operating leverage.</p></div><div><span>Contribution margin</span><strong>{one(canonical.contribution / canonical.revenue * 100)}%</strong><p>Commercial contribution remains a parallel lens.</p></div></div></section><section><Heading number="6" note="FY2025 resource-planning spend by cost center and expense type. The tie to canonical controllable OPEX remains open.">Detailed OPEX &amp; Reconciliation</Heading><OpexSection /></section><section><Heading number="7" note="Each material movement must connect the number to a supported driver, an owner and a management action.">Material Variance Commentary</Heading><Commentary /></section><ManagementConclusion report="performance" /><p style={{fontSize:12,lineHeight:1.6,color:'#53645b',margin:'16px 0 0'}}>Operating data and budget assumptions are simulated; forecasts and PVM are derived management estimates. EBITDA proxy is not statutory EBITDA. Live forecast accuracy has not been validated.</p></main></div>; }
