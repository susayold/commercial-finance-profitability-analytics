/// <reference types="vite/client" />
'use client';
import ManagementConclusion from './finance-conclusions';
import { buildAfterWcConcentration, buildCustomerPriority, priorityEligible } from '../lib/page4-priority.mjs';
import customerSchedule from '../../data/customer_profitability_synthetic.csv?raw';

import { useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, ReceiptText, PieChart, CheckCircle2, CircleDollarSign, Clock3, Database, FileText, Scale, ShieldCheck, Store, Target, TrendingUp, Users, WalletCards } from 'lucide-react';

const channels = ['General Trade','Modern Trade','Marketplace','D2C','Wholesale'] as const;
const amounts = {
  gross: 'gross_sales_vnd_mn', discounts: 'discounts_vnd_mn', rebates: 'rebates_vnd_mn',
  returns: 'returns_vnd_mn', net: 'net_sales_vnd_mn', cogs: 'cogs_vnd_mn', delivery: 'delivery_vnd_mn',
  support: 'customer_support_vnd_mn', contribution: 'contribution_vnd_mn', margin: 'contribution_margin_pct',
  ar: 'ar_balance_vnd_mn', dso: 'dso_days', wc: 'working_capital_cost_vnd_mn',
  after: 'contribution_after_wc_cost_vnd_mn', terms: 'payment_terms_days',
} as const;
type AmountKey = keyof typeof amounts;
type Customer = Record<AmountKey, number> & { id: string; name: string; channel: string; strategic: boolean };

// This fixed, unquoted synthetic schedule is also the input of the release QA.
function readCustomers(csv: string): Customer[] {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const cols = header.split(',');
  const fields = ['customer_id', 'customer_name', 'channel', 'strategic_flag', ...Object.values(amounts)];
  if (lines.length !== 24 || new Set(cols).size !== cols.length || !fields.every(field => cols.includes(field))) return [];
  const rows: Customer[] = [];
  for (const line of lines) {
    const cells = line.split(',').map(value => value.trim());
    if (cells.length !== cols.length || line.includes('"')) return [];
    const row = Object.fromEntries(cols.map((key, i) => [key, cells[i]]));
    if (!/^C\d{2}$/.test(row.customer_id) || !row.customer_name ||
        !channels.some(channel => channel === row.channel) || !['Y', 'N'].includes(row.strategic_flag)) return [];
    const values = Object.fromEntries(Object.entries(amounts).map(([key, col]) =>
      [key, row[col] === '' ? NaN : Number(row[col])])) as Record<AmountKey, number>;
    if (!Object.values(values).every(Number.isFinite) || values.net <= 0 || values.gross <= 0 ||
        values.ar < 0 || values.dso < 0 || values.wc < 0) return [];
    rows.push({ ...values, id: row.customer_id, name: row.customer_name, channel: row.channel, strategic: row.strategic_flag === 'Y' });
  }
  return new Set(rows.map(row => row.id)).size === rows.length &&
    channels.every(channel => rows.some(row => row.channel === channel)) ? rows : [];
}

const customers = readCustomers(customerSchedule);
const sum = (rows: Customer[], key: AmountKey) => rows.reduce((total, row) => total + row[key], 0);
const total = Object.fromEntries(Object.keys(amounts).map(key => [key, sum(customers, key as AmountKey)])) as Record<AmountKey, number>;
const bn = (v:number) => (v/1000).toFixed(1);
const afterWcMargin = (c: Customer) => Number.isFinite(c.net) && c.net > 0 && Number.isFinite(c.after)
  ? c.after / c.net * 100
  : null;
const formatAfterWcMargin = (margin: number | null) => margin === null ? 'n/a' : `${margin.toFixed(2)}%`;
const watchlistAmount = (value: number) => {
  if (value < 0 && Math.abs(value) < 0.001) return 'Below 0 (less than 0.001m in magnitude)';
  return value < 0 ? `−${Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 3 })}`
    : value.toLocaleString('en-US', { maximumFractionDigits: 3 });
};
function weightedAfterWcMargin(rows: Customer[]) {
  if (!rows.length || !rows.every(priorityEligible)) return null;
  const net = rows.reduce((sum, c) => sum + c.net, 0);
  const after = rows.reduce((sum, c) => sum + c.after, 0);
  const margin = after / net * 100;
  return Number.isFinite(margin) ? margin : null;
}
const profitabilityMapRows = customers.flatMap(c => {
  const margin = afterWcMargin(c);
  return margin !== null && Number.isFinite(margin) && priorityEligible(c) ? [{ c, margin }] : [];
});
const mapSalesMax = Math.ceil(Math.max(16000, ...profitabilityMapRows.map(({ c }) => c.net)) / 1000) * 1000;
const mapMarginMin = Math.floor(Math.min(0, ...profitabilityMapRows.map(({ margin }) => margin)) / 5) * 5;
const mapMarginMax = Math.ceil(Math.max(55, ...profitabilityMapRows.map(({ margin }) => margin)) / 5) * 5;
const mapMarginBottom = (margin: number) => `${8 + (margin - mapMarginMin) / (mapMarginMax - mapMarginMin) * 82}%`;
const channelColors:Record<string,string> = {'General Trade':'#0a6351','Modern Trade':'#3b82b6','Marketplace':'#d88b19','D2C':'#8b5cf6','Wholesale':'#9aa3a6'};
function dsoDays(arBalance: number, annualNetSales: number) {
  return Number.isFinite(arBalance) && arBalance >= 0 && Number.isFinite(annualNetSales) && annualNetSales > 0
    ? arBalance / annualNetSales * 365
    : null;
}
const fmtDso = (days: number | null, digits = 1) => days === null ? 'n/a' : `${days.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}d`;
const portfolioDso = dsoDays(total.ar, total.net);
const channelSummary = channels.map(channel => {
  const rows = customers.filter(c => c.channel === channel);
  const net = sum(rows, 'net'), after = sum(rows, 'after'), contribution = sum(rows, 'contribution'), ar = sum(rows, 'ar');
  return { channel, count: rows.length, net, contribution, after, ar,
    margin: net > 0 ? after / net * 100 : null, dso: dsoDays(ar, net) };
});
const arExposureReady = customers.length === 24 && Number.isFinite(total.ar) && total.ar >= 0 &&
  Number.isFinite(total.net) && total.net > 0 && channelSummary.every(row => Number.isFinite(row.ar));
const largestArBalance = arExposureReady ? channelSummary.reduce((largest, row) => Math.max(largest, row.ar), 0) : 0;
const leadingArChannels = largestArBalance > 0 ? channelSummary.filter(row => row.ar === largestArBalance) : [];
const percent = (part: number, base: number, digits = 1) => base > 0 ? (part / base * 100).toFixed(digits) + '%' : 'n/a';
const bnExact = (v: number) => (v / 1000).toFixed(3);

const leadingNetSales = channelSummary.reduce((best, row) => row.net > best.net ? row : best);
const leadingAfterWc = channelSummary.reduce((best, row) => row.after > best.after ? row : best);

function Section({n,title,aside,children}:{n:number;title:string;aside?:React.ReactNode;children:React.ReactNode}) { return <section className="cust4-section"><div className="cust4-section-title"><h2><span>{n}</span>{title}</h2>{aside}</div>{children}</section>; }
function Metric({label,value,detail,icon:Icon}:{label:string;value:string;detail:string;icon:typeof BarChart3}) { return <div className="cust4-metric"><Icon size={20}/><span>{label}</span><strong>{value}</strong><small>{detail}</small></div>; }
function MiniBars({items,color='#0a6351'}:{items:{label:string;value:number}[];color?:string}) { const max=Math.max(...items.map(i=>i.value)); return <div className="cust4-bars">{items.map(i=><div className="cust4-bar-row" key={i.label}><span>{i.label}</span><div><i style={{width:`${Math.max(8,i.value/max*100)}%`,background:color}}/></div><b>{i.value.toFixed(1)}</b></div>)}</div>; }

export default function ProfitabilityPageFour() {
  const [selectedId,setSelectedId]=useState('C06');
  const selected=customers.find(c=>c.id===selectedId && profitabilityMapRows.some(({ c: plotted }) => plotted === c));
  const topGross=[...customers].sort((a,b)=>b.gross-a.gross).slice(0,5);
  const afterWcConcentration = buildAfterWcConcentration(customers);
  const strategic=customers.filter(c=>c.strategic);
  const otherCustomers = customers.filter(c=>!c.strategic);
  const strategicExcludingC06 = strategic.filter(c=>c.id!=='C06');
  const strategicMargin = weightedAfterWcMargin(strategic);
  const otherCustomerMargin = weightedAfterWcMargin(otherCustomers);
  const strategicExcludingC06Margin = weightedAfterWcMargin(strategicExcludingC06);
  const { ranked: priorityRows, watchlist, withheldIds: priorityExceptions } = buildCustomerPriority(customers);
  const c06 = customers.find(c => c.id === 'C06');
  if (!c06) return <section className="cust4-page" aria-label="Customer profitability">
    <p role="status">FY2025 synthetic customer profitability is unavailable. Verify the governed customer schedule before reviewing balances and margins.</p>
  </section>;
  const topGrossShare = sum(topGross, 'gross');
  const afterWcShare = (digits = 1) => afterWcConcentration
    ? percent(afterWcConcentration.topAmount, afterWcConcentration.portfolioAmount, digits) : 'Withheld';
  const c06PeerMargin = afterWcConcentration
    ? weightedAfterWcMargin(customers.filter(c => c.id !== c06.id)) : null;
  const c06ValueShare = afterWcConcentration
    ? percent(c06.after, afterWcConcentration.portfolioAmount) : 'Withheld';
  return <div className="cust4-page">
    <div className="cust4-hero"><div className="cust4-hero-copy"><div className="cust4-kicker">CUSTOMER &amp; CHANNEL PROFITABILITY</div><h1>Revenue quality changes when customer economics are viewed after working-capital cost.</h1><p>FY2025 standalone customer-profitability rehearsal — connecting gross-to-net, service cost, contribution, accounts receivable and working-capital cost. Figures are synthetic and are not additive to the core FY2025 company P&amp;L.</p><div className="cust4-actions"><a href="#commercial">← Back to Commercial</a><a href="#costing">View Cost &amp; Inventory →</a></div></div><div className="cust4-hero-panel"><b><ShieldCheck size={18}/> ACCOUNT ECONOMICS</b><h3>Protect profitable growth,<br/>not revenue at any cost.</h3><div><span>Customers <strong>{customers.length}</strong></span><span>After-WC Margin <strong>{percent(total.after,total.net)}</strong></span><span>Portfolio DSO <strong>{fmtDso(portfolioDso)}</strong></span><span>Top-5 After-WC Value Share <strong>{afterWcShare()}</strong></span></div><em>SYNTHETIC REHEARSAL</em></div></div>
    <div className="cust4-context"><span><CalendarIcon/> <b>Period</b>FY2025</span><span><Store size={21}/> <b>View</b>Customer Profitability</span><span><Users size={21}/> <b>Customers</b>{customers.length}</span><span><Database size={21}/> <b>Data type</b>Synthetic Rehearsal</span><span><TrendingUp size={21}/> <b>Value Lens</b>After-WC Contribution</span><span><ShieldCheck size={21}/> <b>Scope</b>Standalone · Not Additive to Core P&amp;L</span></div>
    <main className="cust4-main">
      <Section n={1} title="Profitability Scorecard"><div className="cust4-score-grid"><Metric icon={Users} label="Customers" value={String(customers.length)} detail="Synthetic rehearsal"/><Metric icon={CircleDollarSign} label="Net Sales" value={bn(total.net)+"bn"} detail="VND bn"/><Metric icon={Target} label="Contribution" value={bn(total.contribution)+"bn"} detail="Pre-WC"/><Metric icon={WalletCards} label="After-WC Contribution" value={bn(total.after)+"bn"} detail="After modeled AR charge"/><Metric icon={TrendingUp} label="Contribution Margin" value={percent(total.contribution,total.net)} detail="Pre-WC"/><Metric icon={Clock3} label="Portfolio DSO" value={fmtDso(portfolioDso)} detail="AR ÷ net sales × 365"/></div><div className="cust4-secondary"><span><ReceiptText size={16}/> WC Cost <b>{bn(total.wc)}bn</b></span><span><Database size={16}/> AR Balance <b>{bn(total.ar)}bn</b></span><span><PieChart size={16}/> Top-5 Gross Sales Share <b>{percent(topGrossShare,total.gross)}</b></span><span><Clock3 size={16}/> Top-5 Value Share <b>{afterWcShare()}</b></span><span><Users size={16}/> Strategic Accounts <b>{strategic.length}</b></span></div></Section>
      <Section n={2} title="From Gross Sales to After-WC Contribution" aside={`${customers.length} accounts · VND bn (nearest VND m)`}><div className="cust4-bridge"><div className="cust4-waterfall">{[['Gross Sales',total.gross,'start'],['Discounts',-total.discounts,'down'],['Rebates',-total.rebates,'down'],['Returns',-total.returns,'down'],['Net Sales',total.net,'start'],['COGS',-total.cogs,'down'],['Delivery',-total.delivery,'down'],['Customer Support',-total.support,'down'],['Contribution',total.contribution,'start'],['Working-Capital Cost',-total.wc,'down'],['After-WC',total.after,'start']].map(([label,valueVndM,tone])=><div key={String(label)} className={`wf-col ${tone}`}><div className="wf-bar" style={{height:`${Math.max(18,Math.abs(Number(valueVndM))/total.gross*125)}px`}}><b>{Number(valueVndM)<0?'(':''}{(Math.abs(Number(valueVndM))/1000).toFixed(3)}{Number(valueVndM)<0?')':''}</b></div><span>{label}</span></div>)}</div><p className="cust4-footnote">Working-capital cost reduces portfolio contribution margin by ~{(total.wc/total.net*100).toFixed(1)}pp.</p></div></Section>
      <Section n={3} title="Customer Profitability Map"><div className="cust4-two-col"><div className="cust4-card"><div className="cust4-scatter"><span className="scatter-y">After-WC Margin (%)</span><span className="scatter-x">Net Sales (VND bn)</span><div className="scatter-mid"/><div className="scatter-vline"/>{mapMarginMin < 0 && <div title="0% after-WC margin" className="scatter-mid" style={{bottom:mapMarginBottom(0),borderTop:'1px solid #799489'}}/>}{profitabilityMapRows.map(({ c, margin }) => {
        const size = 12 + Math.min(Math.max(c.after, 0) / 7600, 1) * 12;
        return <button key={c.id} title={`${c.id} · ${bn(c.net)}bn · ${formatAfterWcMargin(margin)} after WC`} aria-label={`Select ${c.id}`} aria-pressed={selectedId===c.id} aria-controls="cust4-selected-account" onClick={()=>setSelectedId(c.id)} className={selectedId===c.id?'selected':''} style={{left:`${5 + c.net / mapSalesMax * 86}%`,bottom:mapMarginBottom(margin),width:`${size}px`,height:`${size}px`,background:channelColors[c.channel]}}>{c.id==='C06'?'C06':''}</button>;
      })}</div></div><div className="cust4-card cust4-insight"><h3>Customer Profitability Map</h3><p>Bubble size represents positive after-WC contribution. Zero and losses use the minimum size. Only accounts with positive net sales and a reconciled contribution are plotted.</p><p>Scale: VND 0–{mapSalesMax / 1000}bn net sales · {mapMarginMin}% to {mapMarginMax}% after-WC margin{profitabilityMapRows.length !== customers.length && ` · ${customers.length - profitabilityMapRows.length} account(s) withheld`}.</p><p id="cust4-selected-account" role="status" aria-atomic="true">{selected ? <><strong>Selected: {selected.id} · {selected.name}</strong><br/>{selected.channel} · Net sales VND {(selected.net/1000).toFixed(3)}bn · After-WC contribution VND {(selected.after/1000).toFixed(3)}bn ({formatAfterWcMargin(afterWcMargin(selected))}) · DSO {fmtDso(Number.isFinite(selected.dso) && selected.dso>=0 ? selected.dso : null, 2)}</> : 'No eligible account selected.'}</p><div className="cust4-legend">{channels.map(ch=><span key={ch}><i style={{background:channelColors[ch]}}/>{ch}</span>)}</div><div className="cust4-callout"><AlertTriangle size={16}/> <span><strong>C06 case only:</strong> See Section 7 for the sales-share and after-WC margin comparison before reviewing this account’s terms.</span></div></div></div></Section>
      <Section n={4} title="Channel Profitability After Working Capital" aside="Amounts in VND bn"><div className="cust4-two-col"><div className="cust4-card"><table className="cust4-table"><thead><tr><th>Channel</th><th>Customers</th><th>Net Sales</th><th>Pre-WC<br/>Contribution</th><th>After-WC<br/>Contribution</th><th>After-WC<br/>Margin</th><th>DSO</th></tr></thead><tbody>{channelSummary.map(r=><tr key={r.channel}><td><i className="channel-dot" style={{background:channelColors[r.channel]}}/>{r.channel}</td><td>{r.count}</td><td>{bn(r.net)}</td><td>{bn(r.contribution)}</td><td><b>{bn(r.after)}</b></td><td>{formatAfterWcMargin(r.margin)}</td><td>{fmtDso(r.dso)}</td></tr>)}<tr className="total"><td>Total</td><td>{customers.length}</td><td>{bnExact(total.net)}</td><td>{bnExact(total.contribution)}</td><td>{bnExact(total.after)}</td><td>{percent(total.after,total.net,2)}</td><td>{fmtDso(portfolioDso, 2)}</td></tr></tbody></table><p className="cust4-footnote">After-WC margin = after-WC contribution ÷ net sales. DSO uses each FY2025 group’s total AR ÷ total net sales × 365, not the average of customer DSO.</p></div><div className="cust4-card cust4-side-note"><Scale size={28}/><h3>Account economics lens</h3><p>{leadingNetSales.channel} leads net sales (VND {bn(leadingNetSales.net)}bn), while {leadingAfterWc.channel} leads after-WC contribution (VND {bn(leadingAfterWc.after)}bn).</p><p>The model deducts 10% of each FY2025 modeled AR balance, rounded to VND m per customer, as a carrying-cost charge. This is not realized cash flow.</p><p>{!arExposureReady ? 'Modeled AR exposure is unavailable without a complete portfolio basis.' : !leadingArChannels.length ? 'The modeled schedule has no positive AR balance.' : <>Largest modeled AR {leadingArChannels.length === 1 ? 'balance' : 'balances'}: {leadingArChannels.map((row, i) => <span key={row.channel}>{i > 0 ? '; ' : ''}<strong>{row.channel}</strong> (VND {bnExact(row.ar)}bn, {percent(row.ar,total.ar)} of AR vs {percent(row.net,total.net)} of net sales)</span>)}. Use these balances to review exposure, not to rank overdue collections. Verify invoice due dates and receipts before setting collection priorities or changing credit terms.</>}</p><strong>Compare profitability after the modeled charge, not sales alone.</strong></div></div></Section>
      <Section n={5} title="Customer Concentration"><div className="cust4-two-col"><div className="cust4-card"><h3>Top 5 by Gross Sales <small>(VND bn)</small></h3><MiniBars items={topGross.map(c=>({label:`${c.id}  ${c.name}`,value:c.gross/1000}))}/><div className="cust4-share">Top-5 Gross Sales Share <b>{percent(topGrossShare,total.gross,2)}</b></div></div><div className="cust4-card"><h3>Top 5 by After-WC Contribution <small>(VND bn)</small></h3>{afterWcConcentration ? <MiniBars color="#138b68" items={afterWcConcentration.topFive.map(c=>({label:`${c.id}  ${c.name}`,value:c.after/1000}))}/> : null}<div className="cust4-share">Top-5 After-WC Value Share <b>{afterWcShare(2)}</b></div>{afterWcConcentration ? <p className="cust4-footnote">Share of net after-WC contribution across all 24 accounts, including losses.</p> : <p className="cust4-footnote" role="status">Ranking and share withheld: require 24 eligible accounts that tie and a positive portfolio after-WC total.</p>}</div></div></Section>
      <Section n={6} title="Strategic Account Economics"><div className="cust4-card"><div className="cust4-strategic-kpis"><span>Strategic Customers <b>{strategic.length}</b></span><span>Gross Sales <b>{bn(sum(strategic,'gross'))}bn</b></span><span>Net Sales <b>{bn(sum(strategic,'net'))}bn</b></span><span>After-WC Contribution <b>{bn(sum(strategic,'after'))}bn</b></span><span>After-WC Value Share <b>{percent(sum(strategic,'after'),total.after)}</b></span></div><p className="cust4-strategic-list">Strategic customers: <b>{strategic.map(c => c.id).join(', ')}</b></p><div className="cust4-card-note"><ShieldCheck size={16}/> Strategic importance should not exempt account economics from review.</div>{strategic.length === strategicExcludingC06.length + 1 && strategicMargin !== null && otherCustomerMargin !== null && strategicExcludingC06Margin !== null && <p className="cust4-footnote"><b>FY2025 weighted after-WC margin</b> (total after-WC contribution ÷ total net sales): <b>{formatAfterWcMargin(strategicMargin)}</b> across {strategic.length} strategic accounts vs <b>{formatAfterWcMargin(otherCustomerMargin)}</b> across {otherCustomers.length} other accounts. Excluding C06, the {strategicExcludingC06.length} strategic accounts reach <b>{formatAfterWcMargin(strategicExcludingC06Margin)}</b>. This sensitivity does not explain the gap; keep the C06 review account-specific, not a blanket repricing. <a href="https://github.com/susayold/commercial-finance-profitability-analytics/blob/5452961cdc1e5adf075d9bedda4e233f68a97b6c/data/customer_profitability_synthetic.csv?plain=1#L2-L25" style={{textDecoration:'underline'}}>Published baseline source rows</a>.</p>}</div></Section>
      <Section n={7} title="Account Review Case — C06" aside="(VND bn)"><div className="cust4-two-col"><div className="cust4-card"><div className="cust4-waterfall compact">{[['Gross Sales',c06.gross,'start'],['Discounts',-c06.discounts,'down'],['Rebates',-c06.rebates,'down'],['Returns',-c06.returns,'down'],['Net Sales',c06.net,'start'],['COGS',-c06.cogs,'down'],['Delivery',-c06.delivery,'down'],['Support',-c06.support,'down'],['Contribution',c06.contribution,'start']].map(([label,value,tone])=><div key={String(label)} className={`wf-col ${tone}`}><div className="wf-bar" style={{height:`${Math.max(12,Math.abs(Number(value))/c06.gross*100)}px`}}><b>{Number(value)<0?'(':''}{bn(Math.abs(Number(value)))}{Number(value)<0?')':''}</b></div><span>{label}</span></div>)}</div><div className="cust4-c06-metrics"><span>AR Balance <b>{bn(c06.ar)}bn</b></span><span>DSO <b>{fmtDso(c06.dso,2)}</b></span><span>WC Cost <b>{(c06.wc/1000).toFixed(2)}bn</b></span><span>After-WC Contribution <b>{(c06.after/1000).toFixed(2)}bn</b></span><span>After-WC Margin <b>{percent(c06.after,c06.net,2)}</b></span><span>Payment Terms <b>{c06.terms}d</b></span></div></div><div className="cust4-card cust4-review"><div className="cust4-review-badge"><AlertTriangle/> REVIEW TERMS</div><h3>Review C06 terms before protecting incremental volume.</h3><p>Verify trade terms, service costs and payment terms for this account. Compare its share of gross sales and modeled after-WC value across the full portfolio.</p><div className="cust4-compare"><span>Gross sales share <b>{percent(c06.gross,total.gross)}</b></span><span>After-WC value share <b>{c06ValueShare}</b></span><span>After-WC margin <b>{c06PeerMargin === null ? 'Withheld' : `${formatAfterWcMargin(afterWcMargin(c06))} vs ${formatAfterWcMargin(c06PeerMargin)}`}</b></span></div>{c06PeerMargin === null ? <p className="cust4-footnote" role="status">After-WC comparisons require a tied 24-account schedule and positive portfolio after-WC contribution.</p> : <p className="cust4-footnote">Margin: C06 vs. the other 23 accounts, weighted by net sales.</p>}</div></div></Section>
      <Section n={8} title="Top 8 eligible customers by after-WC contribution">
        <div className="cust4-card">
          <p className="cust4-footnote">Ranked by contribution after the modeled working-capital charge, not by margin or credit priority. After-WC margin uses the same account’s net sales.</p>
          <table className="cust4-table priority" aria-label="Top eight eligible accounts by after-WC contribution"><thead><tr><th>Customer</th><th>Channel</th><th>Strategic</th><th>Net Sales<br/><small>VND bn</small></th><th>Pre-WC CM</th><th>DSO</th><th>After-WC Margin</th><th>After-WC Contribution<br/><small>VND bn</small></th><th>Review Status</th></tr></thead><tbody>{priorityRows.map(c=><tr key={c.id} className={c.id==='C06'?'risk-row':''}><td><b>{c.id}</b> {c.name}</td><td>{c.channel}</td><td>{c.strategic?'Yes':'—'}</td><td>{bn(c.net)}</td><td>{c.margin.toFixed(2)}%</td><td>{c.dso.toFixed(1)}d</td><td>{formatAfterWcMargin(afterWcMargin(c))}</td><td><b>{bn(c.after)}</b></td><td><span className={`status ${c.id==='C06'?'review':c.after>5000?'protect':'monitor'}`}>{c.id==='C06'?'REVIEW TERMS':c.after>5000?'PROTECT':'MONITOR'}</span></td></tr>)}</tbody></table>
          {priorityExceptions.length > 0 && <p className="cust4-footnote" role="status">Ranking and watchlist withheld for {priorityExceptions.join(', ')}: verify net sales and the after-working-capital contribution tie.</p>}
        </div>
        <div className="cust4-card" style={{marginTop:12}}>
          <h3>Exception watchlist</h3>
          <p className="cust4-footnote">Separate from the value ranking. It includes the existing C06 terms case and eligible accounts with a modeled after-WC loss. A loss is a review signal, not an overdue balance or a reason to change terms automatically.</p>
          {watchlist.length > 0 ? <table className="cust4-table" aria-label="Eligible customer review exceptions">
            <thead><tr><th>Customer</th><th>After-WC contribution (VND m)</th><th>Review</th></tr></thead>
            <tbody>{watchlist.map(({customer:c,reviewTerms,modeledLoss}) => <tr key={c.id}>
              <th scope="row">{c.id} {c.name}</th><td>{watchlistAmount(c.after)}</td>
              <td>{reviewTerms && <><b>Review terms.</b> See the existing C06 case in Section 7.</>}
              {reviewTerms && modeledLoss && <br />}
              {modeledLoss && <><b>Review economics.</b> Verify service costs and the modeled charge before deciding on volume or terms.</>}</td>
            </tr>)}</tbody>
          </table> : <p className="cust4-footnote">No eligible exceptions on this schedule.</p>}
        </div>
      </Section>
      <Section n={9} title="Management Actions"><div className="cust4-actions-grid">{[['1','Review C06 trade terms','before protecting incremental volume.',Scale],['2','Prioritize Modern Trade','term and service-cost review.',FileText],['3','Shortlist high-after-WC-value D2C','accounts for review; verify invoice aging and receipts before protecting incremental volume.',ShieldCheck],['4','Track concentration separately','for gross sales and after-WC contribution. Rank receivables separately for credit exposure.',BarChart3]].map(([n,t,d,Icon])=><div key={String(n)}><b>{n}</b><Icon size={27}/><strong>{t}</strong><p>{d}</p></div>)}</div></Section>
      <section aria-labelledby="cust4-published-commentary">
        <h2 id="cust4-published-commentary" className="cust4-footnote">Published FY2025 baseline commentary</h2>
        <p className="cust4-footnote">This commentary describes the original published synthetic schedule. Use the scorecard and account detail above for the schedule bundled with this build.</p>
        <ManagementConclusion report="profitability" />
      </section>
      <p style={{fontSize:12,lineHeight:1.6,color:'#53645b',margin:'16px 0 0'}}>Standalone synthetic customer profitability analysis. These results are separate from, and must not be added to, the core FY2025 management P&amp;L on pages 1–3.</p>
    </main>
  </div>;
}
function CalendarIcon(){ return <CalendarDays size={21} aria-hidden="true"/>; }
