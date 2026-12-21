'use client';
import ManagementConclusion, { channelMarginCheck, promotionCaseSummary } from './finance-conclusions';
import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, CheckCircle2, CircleDollarSign, Database, Gauge, ShieldCheck, Target, WalletCards, XCircle } from 'lucide-react';
import data from '../data/generated/page3-commercial.json';
import performanceData from '../data/generated/page2-performance.json';

const f = (v: number, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v: number) => `${f(v)}%`;
const signed = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${f(v, d)}`;
const rate = (value: number, decimals = 2) => Number.isFinite(value) ? `${f(value, decimals)}%` : 'Unavailable';
const commonChannelHurdle = data.channels[0]?.hurdle;
const channelHurdleContext = Number.isFinite(commonChannelHurdle) && data.channels.every(row => row.hurdle === commonChannelHurdle)
  ? rate(commonChannelHurdle, Number.isInteger(commonChannelHurdle) ? 0 : 2) : 'By channel';
function marginScreenLabel(row: (typeof data.channels)[number]) {
  const result = channelMarginCheck(row);
  return result === 'unverified' ? 'Hurdle not verified' : `${result === 'pass' ? 'Meets' : 'Below'} ${rate(row.hurdle, Number.isInteger(row.hurdle) ? 0 : 2)} hurdle`;
}

function Hero() { return <><section className="comm3-hero"><div><span className="comm3-eyebrow">COMMERCIAL PERFORMANCE REPORT</span><h1>Growth is attractive only<br />when price, promotion and<br />channel mix protect contribution.</h1><p>FY2025 commercial finance review — tracing price, volume, mix and gross-to-net leakage through channel contribution, promotion ROI, pricing tests and budget allocation decisions.</p><div className="comm3-actions"><a href="#performance">← Back to P&amp;L Report</a><a href="#profitability">View Profitability Analysis →</a></div></div><aside><span>COMMERCIAL DECISION</span><h2>Protect contribution before funding more volume.</h2><p>Treat the fixed-budget reallocation as a proposal. Release increases only after the promotion ROI and channel margin gates both clear.</p></aside></section><div className="comm3-context"><span>Period <b>FY2025</b></span><span>View <b>Commercial Finance</b></span><span>Channels <b>5</b></span><span>CM Hurdle <b>{channelHurdleContext}</b></span><span>Data type <b>Simulated / Derived</b></span><span>Budget Policy <b>Fixed Envelope</b></span></div></> }
function Heading({ n, children, note }: { n: string; children: React.ReactNode; note?: string }) { return <div className="comm3-heading"><b>{n}</b><div><h2>{children}</h2>{note && <p>{note}</p>}</div></div> }
const promotionRoiReference = 25; // REC-01/02 event-level ROI reference; not a portfolio approval.
function portfolioRoiReadout(rows: typeof data.promotions) {
  if (rows.length !== 8 || new Set(rows.map(row => row.event)).size !== rows.length) return null;
  // The packet stores VND bn. Recover exact monetary cents so a near-25% display cannot flip the decision.
  const cents = (value: number) => {
    if (!Number.isFinite(value)) return null;
    const scaled = value * 1e11;
    const rounded = Math.round(scaled);
    return Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) <= Math.max(1e-7, Number.EPSILON * Math.abs(scaled) * 4)
      ? BigInt(rounded) : null;
  };
  let totalSpend = BigInt(0), totalContribution = BigInt(0), rejected = 0, negative = 0;
  for (const row of rows) {
    const spend = cents(row.spend);
    const contribution = cents(row.incrementalContribution);
    if (!row.event?.trim() || spend === null || spend <= BigInt(0) || contribution === null ||
      (row.decision !== 'APPROVE_WITH_GUARDRAIL' && row.decision !== 'REJECT')) return null;
    totalSpend += spend;
    totalContribution += contribution;
    if (row.decision === 'REJECT') rejected++;
    if (contribution < BigInt(0)) negative++;
  }
  const numerator = totalContribution * BigInt(100);
  const reference = totalSpend * BigInt(promotionRoiReference);
  const result = numerator === reference ? 'at' : numerator > reference ? 'above' : 'below';
  const ratio = Number(numerator) / Number(totalSpend);
  const shown = result !== 'at' && f(ratio) === f(promotionRoiReference)
    ? `${result === 'above' ? '>' : '<'}${pct(promotionRoiReference)}` : pct(ratio);
  return { result, shown, rejected, negative, count: rows.length };
}
function Scorecard() { const promotion = portfolioRoiReadout(data.promotions); const cards: Array<{ label: string; value: string; icon: typeof BarChart3 }> = [['Net Revenue', `${f(data.canonical.revenue)}bn`, BarChart3], ['Commercial Contribution', `${f(data.canonical.contribution)}bn`, CircleDollarSign], ['Contribution Margin', pct(data.canonical.contributionMargin), Gauge], ['Canonical CM reference', pct(data.canonical.hurdle), Target], ['Promotion Cases', '8', WalletCards], ['Fixed Budget Envelope', '4.35bn', Database]].map(([label, value, icon]) => ({ label: String(label), value: String(value), icon: icon as typeof BarChart3 })); return <><div className="comm3-cards six">{cards.map(({ label, value, icon: I }) => <div key={label}><I size={23} /><small>{label}</small><strong>{value}</strong><span>FY2025 Base</span></div>)}</div><div className="comm3-callout" style={promotion && promotion.result !== 'below' ? undefined : {background:'#fff7e6',color:'#684709',borderColor:'#e8d5a3'}}>
      {promotion && promotion.result !== 'below' ? <CheckCircle2 size={18} aria-hidden="true" /> : <XCircle size={18} style={{color:'#80561a'}} aria-hidden="true" />}
      {promotion
        ? <span>Spend-weighted portfolio ROI is <b>{promotion.shown}</b> ({promotion.result} the {promotionRoiReference}% event ROI reference). <b>{promotion.rejected} of {promotion.count}</b> cases are rejected; {promotion.negative} have negative modeled contribution. Assess each case before funding.</span>
        : <span>Spend-weighted portfolio ROI unavailable. Verify positive promotion spend and complete case records before comparing ROI.</span>}
    </div></> }
function channelLedgerSummary(rows: typeof data.channels) {
  const netRevenue = rows.reduce((total, row) => total + row.netRevenue, 0);
  const contribution = rows.reduce((total, row) => total + row.contribution, 0);
  const largest = rows.reduce((leader, row) => row.netRevenue > (leader?.netRevenue ?? -Infinity) ? row : leader, rows[0]);
  return {
    netRevenue, contribution,
    cm: netRevenue > 0 ? contribution / netRevenue * 100 : null,
    leader: largest && netRevenue > 0 && contribution > 0 ? {
      channel: largest.channel,
      netRevenue: largest.netRevenue,
      contribution: largest.contribution,
      netRevenueShare: largest.netRevenue / netRevenue * 100,
      contributionShare: largest.contribution / contribution * 100,
    } : null,
  };
}
function ledgerFeeLabel(row: (typeof data.channels)[number]) {
  if (!Number.isFinite(row.netRevenue) || row.netRevenue <= 0 || !Number.isFinite(row.channelFee)) return 'Ledger: n/a';
  return `${f(row.channelFee / row.netRevenue * 100, 2)}% of net`;
}
function ChannelEconomics() { const max = Math.max(...data.channels.map((c) => c.netRevenue)); const summary = channelLedgerSummary(data.channels); return <div className="comm3-channel-layout"><div className="comm3-channel-bars"><div className="comm3-chart-head"><span>Channel</span><span style={{ gridColumn: 'span 2' }}>Net revenue (VND bn)</span><span>CM %</span></div>{data.channels.map((c) => <div className="comm3-channel-row" key={c.channel}><strong>{c.channel}</strong><i aria-hidden="true"><b style={{ width: `${c.netRevenue / max * 100}%` }} /></i><span>{f(c.netRevenue)}</span><em className={channelMarginCheck(c)} title={marginScreenLabel(c)}>{rate(c.cm, 1)}</em></div>)}<p className="comm3-note"><b>Bars show net revenue only.</b> The CM column uses each channel’s own hurdle and compares unrounded rates.</p></div><div className="comm3-table"><h3>Channel economics</h3><table><thead><tr><th>Channel</th><th>Net Revenue</th><th>Contribution</th><th>GTN %</th><th>Fee rates</th><th>Terms</th><th>CM / Hurdle</th></tr></thead><tbody>{data.channels.map((c) => <tr key={c.channel}><th>{c.channel}</th><td>{f(c.netRevenue)}</td><td>{f(c.contribution)}</td><td>{pct(c.gtnRate)}</td><td>{pct(c.feeRate)} stated<br /><small>{ledgerFeeLabel(c)}</small></td><td>{c.terms}d</td><td><b className={channelMarginCheck(c)}>{rate(c.cm)}</b><br /><small>{marginScreenLabel(c)}</small></td></tr>)}</tbody></table>
      <p className="comm3-note"><b>Fee rates:</b> Stated rates apply to the model’s channel revenue input. The ledger rate is allocated channel fees ÷ net revenue after discounts and returns. The different bases do not establish overcharging.</p>
      <p className="comm3-note"><b>Channel ledger total:</b> VND {f(summary.netRevenue, 3)}bn net revenue · VND {f(summary.contribution, 3)}bn after-cost contribution · {summary.cm === null ? 'n/a' : `${f(summary.cm, 2)}%`} weighted CM.</p>
      {summary.leader && <p className="comm3-note"><b>{summary.leader.channel}:</b> VND {f(summary.leader.netRevenue, 3)}bn net revenue ({f(summary.leader.netRevenueShare, 2)}% of ledger net revenue) and VND {f(summary.leader.contribution, 3)}bn contribution ({f(summary.leader.contributionShare, 2)}% of ledger contribution).</p>}
      <p className="comm3-note">Channel rows reconcile Net Revenue − COGS − Fee − Trade Spend − Variable Fulfilment within the detailed operating ledger, before OPEX and any working-capital charge. Weighted CM is total after-cost contribution ÷ total net revenue, not an average of channel margins. This ledger does not tie to the separate canonical FY2025 Base scorecard.</p></div></div> }
function GtnBridge() {
  const gross = data.totals.grossSales;
  const net = data.totals.revenue;
  const grossRate = (amount: number, basis: number) =>
    Number.isFinite(amount) && Number.isFinite(basis) && basis > 0 ? amount / basis * 100 : null;
  const market = data.channels.find(c => c.channelKey === 'CH03');
  const d2c = data.channels.find(c => c.channelKey === 'CH04');
  const channelGtn = data.channels.map(c => ({ channel: c.channel, rate: grossRate(c.gtnLeakage, c.grossSales) }));
  const marketAmounts = market ? [market.discount, market.returns, market.rebates, market.voucherSupport] : [];
  const marketReady = market && data.channels.filter(row => row.channelKey === 'CH03').length === 1 &&
    [market.grossSales, market.netRevenue, market.gtnLeakage, ...marketAmounts].every(value => Number.isFinite(value) && value >= 0) &&
    Math.abs(market.grossSales - market.netRevenue - market.gtnLeakage) < 1e-9 &&
    Math.abs(market.gtnLeakage - marketAmounts.reduce((sum, value) => sum + value, 0)) < 1e-9;
  const marketDiscount = marketReady ? grossRate(market.discount, market.grossSales) : null;
  const marketReturns = marketReady ? grossRate(market.returns, market.grossSales) : null;
  const marketDeductions = marketReady ? grossRate(market.gtnLeakage, market.grossSales) : null;
  const marketReadout = marketDiscount === null || marketReturns === null || marketDeductions === null
    ? 'Verify the Marketplace gross-sales and deduction basis before prioritizing reviews.'
    : `Marketplace modeled leakage is ${f(marketDeductions, 2)}% of gross sales: discounts contribute ${f(marketDiscount, 2)} pp and returns ${f(marketReturns, 2)} pp. ` +
      (marketDiscount === 0 && marketReturns === 0 ? 'Neither modeled amount points to a review priority.'
        : f(marketDiscount, 2) === f(marketReturns, 2) ? 'Review discounts and returns together; neither leads at this precision.'
        : marketReturns > marketDiscount ? 'Of those two, verify return credits and reasons first.'
        : 'Of those two, verify discount schedules and credits first.');
  const d2cReturns = d2c ? grossRate(d2c.returns, d2c.grossSales) : null;
  const d2cRanksFirst = d2cReturns !== null && data.channels.filter(c => c !== d2c).every(c => {
    const rate = grossRate(c.returns, c.grossSales);
    return rate !== null && d2cReturns > rate;
  });
  const items = [
    ['Discount', data.channels.reduce((s, c) => s + c.discount, 0)],
    ['Returns', data.channels.reduce((s, c) => s + c.returns, 0)],
    ['Rebates', data.channels.reduce((s, c) => s + c.rebates, 0)],
    ['Voucher Support', data.channels.reduce((s, c) => s + c.voucherSupport, 0)],
  ] as const;
  const deductions = items.reduce((sum, [, amount]) => sum + amount, 0);
  const totalRate = Math.abs(gross - net - deductions) < 1e-9 ? grossRate(gross - net, gross) : null;
  const zeroInputs = items.slice(2).filter(([, amount]) => amount === 0).map(([name]) => name.toLowerCase());
  return <div className="comm3-gtn">
    <div>
      <div className="comm3-waterfall">
        <div className="start" style={{ height: '210px' }}><span>Gross Sales</span><b>{f(gross, 3)}</b></div>
        {items.map(([name, amount]) => {
          const share = deductions > 0 ? amount / deductions * 100 : null;
          return <div key={name} style={{ background: 'transparent', color: '#4b5750' }}>
            <span>{name}</span><b>{amount === 0 ? f(amount, 3) : `(${f(amount, 3)})`}</b>
            <small>{share === null ? '—' : `${f(share, 2)}%`}</small>
            <i aria-hidden="true" style={{ display: 'block', height: '4px', background: '#e9ece8', marginTop: '7px' }}>
              <i style={{ display: 'block', height: '100%', width: `${share ?? 0}%`, background: '#b42d2d' }} />
            </i>
          </div>;
        })}
        <div className="end" style={{ height: `${gross > 0 ? net / gross * 210 : 0}px` }}><span>Net Revenue</span><b>{f(net, 3)}</b></div>
      </div>
      <p className="comm3-note">VND bn. Gross and net columns share a sales scale; red bars show share of total modeled deductions. {zeroInputs.length > 0 && <>Zero inputs ({zeroInputs.join(' and ')}) do not establish that real deductions were absent.</>}</p>
    </div>
    <div className="comm3-gtn-side"><h3>Gross-to-Net quality</h3><strong>{totalRate === null ? 'n/a' : `${f(deductions)}bn`}</strong><span>Total leakage · {totalRate === null ? 'gross-to-net basis unavailable' : `${pct(totalRate)} of Gross Sales`}</span>{channelGtn.sort((a, b) => (b.rate ?? -Infinity) - (a.rate ?? -Infinity)).map(({ channel, rate }) => <p key={channel}><span>{channel}</span><b>{rate === null ? 'n/a' : pct(rate)}</b></p>)}<div className="comm3-callout small"><XCircle size={16} /> {marketReadout} {' '}{d2cReturns === null ? 'Verify the D2C gross-sales and return basis before interpreting its rate.' : `In D2C, validate return credits and reasons: modeled return value is ${f(d2cReturns, 2)}% of gross sales${d2cRanksFirst ? ', the highest rate in this ledger' : ''}.`} Rates alone do not identify a cause.</div></div>
  </div>;
}
function commercialPvmChain() {
  const monthly = performanceData.pvm;
  const expected = new Set(['PRICE', 'VOLUME', 'MIX_RESIDUAL', 'NEW_DISCONTINUED', 'GTN_LEAKAGE']);
  // Source VND bn values are rounded to six decimals (VND 1,000). Allow rounding across components and endpoints only.
  const close = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance + 1e-12;
  if (!Array.isArray(monthly) || monthly.length !== 12) return null;
  const totals = new Map<string, number>();
  let previousClose: number | undefined;
  for (const [i, month] of monthly.entries()) {
    if (!month || month.month !== `2025-${String(i + 1).padStart(2, '0')}` ||
        ![month.baseRevenue, month.currentRevenue, month.delta].every(Number.isFinite) ||
        !Array.isArray(month.components) || month.components.length !== expected.size) return null;
    if (previousClose !== undefined && !close(month.baseRevenue, previousClose, 0.000001)) return null;
    if (!close(month.currentRevenue - month.baseRevenue, month.delta, 0.000002)) return null;
    const seen = new Set<string>();
    let subtotal = 0;
    for (const item of month.components) {
      if (!item || !expected.has(item.component) || seen.has(item.component) || !Number.isFinite(item.amount)) return null;
      seen.add(item.component);
      subtotal += item.amount;
      totals.set(item.component, (totals.get(item.component) ?? 0) + item.amount);
    }
    if (!close(subtotal, month.delta, 0.000003)) return null;
    previousClose = month.currentRevenue;
  }
  const start = monthly[0].baseRevenue;
  const end = monthly[monthly.length - 1].currentRevenue;
  const change = end - start;
  // Twelve months × five amounts × VND 500 half-unit, plus two rounded endpoints: VND 31,000.
  if (!close([...totals.values()].reduce((a, b) => a + b, 0), change, 0.000031)) return null;
  return { start, end, change, drivers: [...totals].map(([component, amount]) => ({ component, amount })) };
}
function Pvm() {
  const chain = commercialPvmChain();
  if (!chain) return <p>Chained monthly revenue bridge withheld until all 12 FY2025 monthly bridges reconcile.</p>;
  const labels: Record<string, string> = {
    PRICE: 'Net price at base units',
    VOLUME: 'Volume at base net price',
    MIX_RESIDUAL: 'Price × volume interaction',
    NEW_DISCONTINUED: 'New / discontinued',
    GTN_LEAKAGE: 'GTN (not isolated)',
  };
  const max = Math.max(...chain.drivers.map((p) => Math.abs(p.amount)), 0.001);
  return <div className="comm3-pvm">
    <div className="comm3-pvm-bars">
      <div className="start" style={{ height: '175px' }}><span>Dec 2024 Net Revenue</span><b>{f(chain.start * 1000, 3)}</b></div>
      {chain.drivers.map((p) => <div key={p.component} className={p.amount < 0 ? 'negative' : ''} style={{ height: `${Math.max(60, Math.abs(p.amount) / max * 155)}px` }}><span>{labels[p.component] ?? p.component}</span><b>{signed(p.amount * 1000, 3)}</b></div>)}
      <div className="end" style={{ height: '190px' }}><span>Dec 2025 Net Revenue</span><b>{f(chain.end * 1000, 3)}</b></div>
    </div>
    <div className="comm3-driver-table">
      <h3>Chained revenue drivers · VND m</h3>
      {chain.drivers.map((p) => <p key={p.component}><span>{labels[p.component] ?? p.component}</span><b className={p.amount < 0 ? 'negative' : 'positive'}>{signed(p.amount * 1000, 3)}m</b><small>PROXY_DERIVED</small></p>)}
      <div className="comm3-callout small"><CheckCircle2 size={16} /> Net revenue changed {signed(chain.change * 1000, 3)}m from Dec 2024 to Dec 2025. The bars sum 12 month-to-prior-month bridges; they do not compare full-year totals.</div>
      <p>Net price includes gross-to-net effects. The interaction is the change in net price multiplied by the change in units at SKU × channel level, not a separately measured portfolio mix effect.</p>
    </div>
  </div>;
}
function Promotions() { const [selected, setSelected] = useState(data.promotions[0].event); const active = data.promotions.find((p) => p.event === selected) ?? data.promotions[0]; const hurdle = data.canonical.hurdle; const showE04Floor = active.event === 'E04' && active.evidence === 'SIMULATED_DERIVED' && hurdle === 25 && active.spend === 0.1 && active.incrementalRevenue === 2.34 && active.incrementalContribution === 0.0638; const max = Math.max(...data.promotions.map((p) => Math.abs(p.roi)), hurdle); const axis = (roi: number) => 50 + roi / max * 50; return <div className="comm3-promo"><div className="comm3-roi-chart"><div className="comm3-roi-guide" aria-hidden="true"><div><span className="comm3-roi-hurdle" style={{ left: `${axis(hurdle)}%` }}>{hurdle}% hurdle</span></div></div>{data.promotions.map((p) => <button key={p.event} className={selected === p.event ? 'selected' : ''} onClick={() => setSelected(p.event)}><span>{p.event}</span><i aria-hidden="true"><b className={p.incrementalContribution > 0 && p.roi < hurdle ? 'amber' : p.decision === 'REJECT' ? 'red' : 'green'} style={{ width: `${Math.abs(axis(p.roi) - 50)}%`, marginLeft: `${Math.min(axis(p.roi), 50)}%` }} /><span className="comm3-roi-marker" style={{ left: `${axis(hurdle)}%` }} /></i><strong>{signed(p.roi)}%</strong></button>)}</div><div className="comm3-promo-detail"><h3>{active.event} · {active.name}</h3><span>{active.channel}</span><dl><div><dt>Spend</dt><dd>{f(active.spend * 1000, 2)}m VND</dd></div><div><dt>Incremental Revenue</dt><dd>{f(active.incrementalRevenue * 1000, 2)}m VND</dd></div><div><dt>Incremental Contribution</dt><dd className={active.incrementalContribution < 0 ? 'negative' : 'positive'}>{signed(active.incrementalContribution * 1000, 2)}m VND</dd></div><div><dt>ROI</dt><dd>{signed(active.roi, 2)}%</dd></div></dl><b className={`comm3-decision ${active.decision === 'REJECT' ? 'reject' : 'approve'}`}>{active.decision.replaceAll('_', ' ')}</b>{showE04Floor && <p className="comm3-note" data-promo-case="E04"><b>Modeled ROI floor.</b> The <a href="https://github.com/susayold/commercial-finance-profitability-analytics/blob/0cff9ddd8465ccc88e8825ed626ad539bb0b331f/data/promotion_roi_synthetic.csv?plain=1#L5" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>archived E04 case</a> needs 27,473 additional whole units (~15.263% uplift) to clear 25% ROI at unchanged net price, unit variable cost and spend. At +15% volume, contribution remains positive (+VND 22.85m after spend), but ROI is 22.85% and misses the hurdle. This is a sensitivity, not spend authorization.</p>}</div></div> }
const marketplacePricingPolicy = { volumeLossCapPct: 3, netCmHurdlePct: 25 };
// The pricing packet holds a display label; resolve it via the governed channel roster.
function pricingChannelKey(label: string) {
  const matches = data.channels.filter(row => row.channel === label);
  const key = matches.length === 1 ? matches[0].channelKey : null;
  return key && data.channels.filter(row => row.channelKey === key).length === 1 ? key : null;
}

function archivedP03Matches() {
  const rows = data.pricing.filter((row) => row.id === 'P03');
  const row = rows[0];
  return rows.length === 1 && pricingChannelKey(row.channel) === 'CH03' &&
    marketplacePricingPolicy.volumeLossCapPct === 3 && marketplacePricingPolicy.netCmHurdlePct === 25 &&
    row.priceChange === 6 && row.elasticity === -1.8 && row.volumeChange === -10.8 &&
    row.contributionDelta === 0.3457728 && row.breakEven === 43.0556;
}
function pricingScreen(p: (typeof data.pricing)[number]) {
  if (p.contributionDelta <= 0) return ['REJECT', 'Modeled incremental contribution is not positive.'] as const;
  const key = pricingChannelKey(p.channel);
  if (!key) return ['HOLD', 'Verify the model channel identity before applying pricing guardrails.'] as const;
  if (key === 'CH03' && p.volumeChange < -marketplacePricingPolicy.volumeLossCapPct) {
    return ['HOLD', `REC-03: modeled Marketplace volume loss exceeds ${marketplacePricingPolicy.volumeLossCapPct}%.`] as const;
  }
  return ['REVIEW', 'Verify channel margin and volume guardrails before approval.'] as const;
}
function Pricing() { return <div className="comm3-pricing"><div className="comm3-table"><table><thead><tr><th>Test</th><th>Channel</th><th>Price Δ</th><th>Volume Δ</th><th>Elasticity</th><th scope="col">Contribution Δ (VND m)</th><th scope="col">Price Δ crossover</th><th>Decision screen</th></tr></thead><tbody>{data.pricing.map((p) => { const [status, reason] = pricingScreen(p); return <tr key={p.id}><th>{p.id}</th><td>{p.channel}</td><td className={p.priceChange >= 0 ? 'positive' : 'negative'}>{signed(p.priceChange)}%</td><td>{signed(p.volumeChange)}%</td><td>{f(p.elasticity, 1)}</td><td className={p.contributionDelta < 0 ? 'negative' : 'positive'}>{signed(p.contributionDelta * 1000).replace(/^-/, "−")}</td><td>{f(p.breakEven)}%</td><td><b className={status === 'REVIEW' ? undefined : 'fail'} title={reason}>{status}</b></td></tr>; })}</tbody></table><p className="comm3-note">The crossover is the other price change (besides 0%) where modeled total contribution matches its baseline, assuming a linear volume response and unchanged unit cost; it is not a price recommendation.</p>{archivedP03Matches() && <p className="comm3-note" data-pricing-case="P03"><b>Why a smaller P03 price rise still does not clear the screen.</b> In the <a href="https://github.com/susayold/commercial-finance-profitability-analytics/blob/e5535079614498cdc61d329b14afc27f9e0054bd/data/pricing_simulator_synthetic.csv?plain=1#L4" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>archived simulation</a>, with linear volume response and unchanged unit cost, the 3% volume-loss cap limits price to VND 73,200 (about +1.67%) and simple pre-fee margin to 13.93%. A 25% simple margin would need VND 84,000 and imply −30% volume. This sensitivity is not an official fee-inclusive margin test, observed demand, or a price recommendation.</p>}</div><div className="comm3-callout"><Target size={17} /> REC-03 Marketplace pricing requires net CM ≥{marketplacePricingPolicy.netCmHurdlePct}% and volume loss ≤{marketplacePricingPolicy.volumeLossCapPct}%. Check net CM on the approved channel cost basis; the simplified contribution test alone does not establish the fee-inclusive margin or approve a price change.</div></div> }
// Modeled REC-01 funding floor (Management Recommendation Register, 2026-08-30).
// Unlike the channel economics diagnostic, it is not set by dim_channel.CMHurdle.
const rec01FundingCmFloor = 25;
function allocationEvidence() {
  const held = data.budget.flatMap(proposal => {
    if (!Number.isFinite(proposal.delta) || proposal.delta <= 0) return [];
    const matches = data.channels.filter(row => row.channel === proposal.channel);
    const proposed = `${proposal.channel}: proposed VND ${f(proposal.delta * 1000, 0)}m increase`;
    const channel = matches[0];
    if (matches.length !== 1 || !channel || channel.netRevenue <= 0 ||
        ![channel.netRevenue, channel.contribution, channel.cogs, channel.channelFee,
          channel.tradeSpend, channel.variableFulfilment, channel.cm, channel.hurdle].every(Number.isFinite) ||
        Math.abs(channel.netRevenue - channel.cogs - channel.channelFee - channel.tradeSpend -
          channel.variableFulfilment - channel.contribution) >= 1e-9 ||
        Math.abs(channel.cm - channel.contribution / channel.netRevenue * 100) >= 1e-8) {
      return [`${proposed}: verify the channel contribution margin and its basis before release.`];
    }
    const fundingBelow = channel.cm < rec01FundingCmFloor;
    const channelBelow = channelMarginCheck(channel) === 'fail';
    if (!fundingBelow && !channelBelow) return [];
    const diagnostic = rate(channel.hurdle, Number.isInteger(channel.hurdle) ? 0 : 2);
    const applicable = [
      ...(fundingBelow ? [`the ${rec01FundingCmFloor}% REC-01 funding floor`] : []),
      ...(channelBelow && channel.hurdle !== rec01FundingCmFloor ? [`its ${diagnostic} modeled channel hurdle`] : []),
    ].join(' and ');
    const threshold = fundingBelow ? rec01FundingCmFloor : channel.hurdle;
    const margin = rate(channel.cm) === rate(threshold) ? `<${rate(threshold)}` : rate(channel.cm);
    const marginal = Number.isFinite(proposal.marginalRoi) ? ` at ${pct(proposal.marginalRoi)} modeled marginal ROI` : '';
    const separate = fundingBelow && !channelBelow ? ` The separate ${diagnostic} channel screen is met.` : '';
    return [`${proposed}${marginal}, but ${margin} CM is below ${applicable}.${separate}`];
  });
  return held.length ? `${held.join(' ')} Hold the flagged ${held.length === 1 ? 'increase' : 'increases'} pending review. Verify event-level promotion ROI separately.`
    : 'Confirm both commercial gates before moving funds; this allocation is not an approval.';
}
function Budget() {
  const rows = data.budget;
  const total = (field: 'current' | 'recommended' | 'incrementalContribution') => {
    if (!rows.length || !rows.every((row) => Number.isFinite(row[field]))) return null;
    const sum = rows.reduce((value, row) => value + row[field], 0);
    return Number.isFinite(sum) ? sum : null;
  };
  const amountBn = (value: number | null) => value === null || !Number.isFinite(value) ? 'Unavailable' : `${f(value, 2)}bn`;
  const contributionBn = total('incrementalContribution');
  const contributionMn = contributionBn === null ? null : contributionBn * 1000;
  const modeledDelta = contributionMn === null || !Number.isFinite(contributionMn)
    ? 'Unavailable'
    : `${contributionMn.toLocaleString('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })}m`;
  const contributionTone = contributionMn !== null && Number.isFinite(contributionMn) && Math.abs(contributionMn) >= 0.005
    ? contributionMn > 0 ? 'positive' : 'negative'
    : undefined;
  const barMax = Math.max(0, ...rows.flatMap(({current, recommended}) => [current, recommended]).filter(Number.isFinite));
  return <div className="comm3-budget">
    <div className="comm3-budget-bars">
      {rows.map((row) => <div key={row.channel}><span>{row.channel}</span><i>
        {Number.isFinite(row.current) && barMax > 0 && <b style={{ width: `${row.current / barMax * 100}%` }} />}
        {Number.isFinite(row.recommended) && barMax > 0 && <em style={{ width: `${row.recommended / barMax * 100}%` }} />}
      </i><strong>{amountBn(row.recommended)}</strong><small>{Number.isFinite(row.delta) ? `${row.delta.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' })}bn` : 'Unavailable'}</small></div>)}
      <div className="comm3-budget-legend"><i /> Current <i /> Proposed</div>
    </div>
    <div className="comm3-budget-summary"><h3>Fixed-envelope proposal</h3>
      <div><span>Current budget</span><b>{amountBn(total('current'))}</b></div>
      <div><span>Proposed budget</span><b>{amountBn(total('recommended'))}</b></div>
      <div><span>Modeled Δ contribution · full proposal</span><b className={contributionTone}>{modeledDelta}</b></div>
      <p>{allocationEvidence()}</p>
    </div>
  </div>;
}
const negativeCaseReview = promotionCaseSummary
  ? promotionCaseSummary.negative.length
    ? `Negative modeled contribution after spend: ${promotionCaseSummary.negative.length} ${promotionCaseSummary.negative.length === 1 ? 'case' : 'cases'} (${promotionCaseSummary.negative.join(', ')}).`
    : 'No modeled case has negative contribution after spend.'
  : 'Verify the underlying promotion cases before identifying negative contribution.';
function Register() { const rows = [{ id: 'REC-01', title: 'Reallocate promotion budget', owner: 'Commercial Finance', action: 'Check promotion ROI ≥25% (contribution after spend ÷ spend) and channel CM ≥25% (contribution ÷ net sales) before releasing increases. Positive modeled contribution alone does not clear either requirement.', status: 'REVIEW BEFORE RELEASE' }, { id: 'REC-02', title: 'Stop or redesign negative-contribution promotions', owner: 'Revenue Growth Manager', action: `${negativeCaseReview} Do not scale events below 25% ROI; review after the promotion.`, status: 'ACTIVE' }, { id: 'REC-03', title: 'Enforce Marketplace price floors', owner: 'E-commerce Finance', action: 'Require Marketplace net CM ≥25% on a fee-inclusive basis and volume loss ≤3%. Verify both in a two-week test before approval; positive modeled contribution alone is not clearance.', status: 'ACTIVE' }]; return <div className="comm3-register">{rows.map((r) => <article key={r.id}><span>{r.id}</span><div><h3>{r.title}</h3><p>{r.action}</p><small>Owner: {r.owner}</small></div><b>{r.status}</b></article>)}</div> }
function Takeaway() { return <div className="comm3-takeaway"><div><p><CheckCircle2 /> Volume accounts for most of the December-to-December bridge. The net-price effect alone does not prove pricing power.</p><p><CheckCircle2 /> General Trade is the largest revenue pool; Modern Trade, Marketplace and D2C are below the 25% CM hurdle, while Wholesale clears it.</p><p><ArrowDownRight /> GTN leakage is material; e-commerce requires the tightest discount and returns control.</p><p><Target /> Average promotion ROI clears the hurdle, but case-level discipline remains essential.</p><p><WalletCards /> Review the proposed VND 4.35bn allocation without moving funds before both gates clear.</p></div><aside><h3>Next questions</h3><a href="#profitability">Which customers destroy value after working-capital cost? <ArrowRight size={14} /></a><a href="#costing">Where should standard costing explain the margin gap? <ArrowRight size={14} /></a><a href="#cash">Where is cash trapped by channel terms? <ArrowRight size={14} /></a></aside></div> }
export default function CommercialPageThree() { return <div className="comm3-page"><Hero /><main className="comm3-main"><section><Heading n="1">Commercial Scorecard</Heading><Scorecard /></section><section><Heading n="2" note="Which channels convert sales into contribution after commercial costs?">Channel Economics</Heading><ChannelEconomics /></section><section><Heading n="3" note="Discounts, returns, rebates and voucher support determine revenue quality before contribution. ">Gross-to-Net Revenue Quality</Heading><GtnBridge /></section><section><Heading n="4" note="Monthly SKU × channel chain · VND million">Revenue Driver Bridge</Heading><Pvm /></section><section><Heading n="5" note="Eight cases; decision hurdle is ROI ≥ 25%.">Promotion ROI</Heading><Promotions /></section><section><Heading n="6" note="Which price changes create contribution after volume response?">Pricing Tests</Heading><Pricing /></section><section><Heading n="7" note="Current vs proposed budgets by channel; no approval implied.">Commercial Budget Reallocation</Heading><Budget /></section><section><Heading n="8" note="Simulated case-study controls; no approval to spend or change prices.">Commercial Decision Register</Heading><Register /></section><ManagementConclusion report="commercial" /><p style={{fontSize:12,lineHeight:1.6,color:'#53645b',margin:'16px 0 0'}}>Commercial results use simulated sales data and derived management estimates, including PVM, promotion and budget scenarios.</p></main></div> }
