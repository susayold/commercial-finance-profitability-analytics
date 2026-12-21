#!/usr/bin/env node
import fs from 'node:fs';
const root = process.cwd();
const read = (p) => fs.readFileSync(`${root}/${p}`, 'utf8');
const json = (p) => JSON.parse(read(p));
const fail = [];
const need = (cond, msg) => { if (!cond) fail.push(msg); };
const p1 = read('site/app/executive-page1.tsx');
const p2 = read('site/app/performance-page2.tsx');
const p3 = read('site/app/commercial-page3.tsx');
const p4 = read('site/app/profitability-page4.tsx');
const p5 = read('site/app/costing-page5.tsx');
const p6 = read('site/app/resources-page6.tsx');
const p7 = read('site/app/cash-page7.tsx');
const p8 = read('site/app/forecast-page8.tsx');
const p9 = read('site/app/evidence-page9.tsx');
const p10 = read('site/app/dashboard-page10.tsx');
const d3 = json('site/data/generated/page3-commercial.json');
const d5 = json('site/data/generated/page5-costing.json');
const d8 = json('site/data/generated/page8-forecast.json');
const d9 = json('site/data/generated/page9-evidence.json');
const d10 = json('site/data/generated/page10-dashboard.json');
need(/RECOMMENDATION/.test(p1) && /Recommend the Base plan/.test(p1) && /Historical out-of-sample backtest passed on simulated data/.test(p1) && /live forecast accuracy has not been validated/.test(p1) && /not statutory EBITDA/.test(p1) && !/Evidence Boundary|className="exec1-evidence"/.test(p1), 'Page 1 recommendation, disclosure or retired panel mismatch');
// Executive question labels are display text, never the report hash (e.g. Cash & Working Capital → #cash).
const questionTable = read('site/lib/page1-data.ts').match(/^\s*questions\s*:\s*\[([\s\S]*?)^\s*\]\s*(?:satisfies\b|,)/m)?.[1] ?? '';
const questionTuple = /\[\s*(?:'[^'\r\n]*'|"[^"\r\n]*")\s*,\s*(['"])([^'"\r\n]+)\1\s*,\s*(['"])([a-z][a-z0-9-]*)\3\s*\]/g;
const questionRoutes = [...questionTable.matchAll(questionTuple)].map(([, , label, , route]) => [label, route]);
const expectedQuestionRoutes = new Map([
  ['Performance', 'performance'], ['Commercial', 'commercial'], ['Profitability', 'profitability'],
  ['Cash & Working Capital', 'cash'], ['Forecast', 'forecast'],
]);
const reportPages = read('site/app/report-page.tsx').match(/^\s*const\s+pages\b[^\r\n]*?=\s*\[([\s\S]*?)^\s*\];/m)?.[1] ?? '';
const registeredRoutes = [...reportPages.matchAll(/\{\s*id\s*:\s*(['"])([a-z][a-z0-9-]*)\1\s*,/g)].map(([, , id]) => id);
need(questionRoutes.length === expectedQuestionRoutes.size && questionTable.replace(questionTuple, '').replace(/[\s,]/g, '') === '' &&
  new Set(questionRoutes.map(([label]) => label)).size === expectedQuestionRoutes.size, 'Page 1 must define five distinct Executive question links with explicit route ids');
for (const [label, expectedRoute] of expectedQuestionRoutes) {
  const route = questionRoutes.find(([candidate]) => candidate === label)?.[1];
  need(route === expectedRoute && registeredRoutes.filter((id) => id === route).length === 1,
    `Page 1 Executive question ${label}: expected registered #${expectedRoute}; found ${route ? '#' + route : 'missing route'} (${registeredRoutes.filter((id) => id === route).length} registry entries)`);
}
need(/page1Data\.questions\.map\s*\(\s*\(\s*\[\s*\w+\s*,\s*\w+\s*,\s*(\w+)\s*\]\s*\)\s*=>\s*<a\b[^>]*\bhref\s*=\s*\{\s*`#\$\{\s*\1\s*\}`\s*\}/.test(p1) &&
  /function\s+ExecutivePageOne\b[\s\S]*<Questions\s*\/>/.test(p1), 'Page 1 Executive questions must render their explicit route ids as hashes');
need(/separate from the canonical FY2025 Base scenario/.test(p2), 'Page 2 comparator boundary missing');
// The channel ledger's own hurdle is not the separate canonical 25% reference or the promotion ROI rule.
const [channelHeader, ...channelRows] = read('data/finance_model/final_v1/dim_channel.csv').trim().split(/\r?\n/).map(line => line.split(','));
const channelCols = Object.fromEntries(channelHeader.map((name, i) => [name, i]));
const channelHurdles = new Map();
for (const cells of channelRows) {
  const key = cells[channelCols.ChannelKey];
  const raw = cells[channelCols.CMHurdle]?.trim();
  const hurdle = Number(raw) * 100;
  need(Boolean(key) && !channelHurdles.has(key) && Boolean(raw) && Number.isFinite(hurdle), 'Page 3 channel hurdle source is invalid: ' + key);
  channelHurdles.set(key, hurdle);
}
need(d3.channels.length === channelHurdles.size && new Set(d3.channels.map(row => row.channelKey)).size === d3.channels.length &&
  d3.channels.every(row => Number.isFinite(row.hurdle) && row.hurdle === channelHurdles.get(row.channelKey) &&
    Number.isFinite(row.cm) && row.netRevenue > 0 && Math.abs(row.cm - row.contribution / row.netRevenue * 100) < 1e-9),
  'Page 3 published channel hurdle or weighted CM differs from the governed source');
// Page 3 deduction bars represent shares of deductions; zero modeled inputs must not render positive bars.
const gtnView = p3.slice(p3.indexOf('function GtnBridge()'), p3.indexOf('function commercialPvmChain()'));
const gtnFields = ['discount', 'returns', 'rebates', 'voucherSupport'];
const grossToNetDeductions = d3.channels.reduce((sum, row) => sum + gtnFields.reduce((subtotal, key) => subtotal + row[key], 0), 0);
need(Number.isFinite(grossToNetDeductions) &&
  Math.abs(d3.totals.grossSales - d3.totals.revenue - grossToNetDeductions) < 1e-7 &&
  Math.abs(d3.totals.gtnLeakage - grossToNetDeductions) < 1e-7,
  'Page 3 gross-to-net deduction source does not reconcile');
need(gtnFields.every((key) => gtnView.includes('c.' + key)) &&
  /deductions > 0 \? amount \/ deductions \* 100 : null/.test(gtnView) &&
  gtnView.includes('width: `${share ?? 0}%`') && !gtnView.includes('Math.max(58,') &&
  gtnView.includes('share of total modeled deductions') && gtnView.includes('do not establish that real deductions were absent'),
  'Page 3 gross-to-net chart must use deduction shares and distinguish modeled zero');
const conclusions = read('site/app/finance-conclusions.tsx');
const channelView = p3.slice(p3.indexOf('function ChannelEconomics()'), p3.indexOf('function GtnBridge()'));
const commercialConclusion = conclusions.slice(conclusions.indexOf('"commercial":'), conclusions.indexOf('"profitability":'));
need((channelView.match(/channelMarginCheck\(c\)/g) || []).length === 2 &&
  channelView.includes('marginScreenLabel(c)') && /row\.cm\s*>=\s*row\.hurdle/.test(conclusions) &&
  commercialConclusion.includes('clearedChannelNames') && commercialConclusion.includes('marketplaceGtn.hurdle'),
  'Page 3 Channel Economics and Detailed Conclusions must apply each row’s own modeled hurdle');
for (const [source, id] of [[p1,'executive'],[p2,'performance'],[p3,'commercial'],[p4,'profitability'],[p5,'costing'],[p6,'resources'],[p7,'cash'],[p8,'forecast'],[p9,'controls'],[p10,'dashboard']]) need(source.includes('report="'+id+'"'), 'Detailed conclusion missing: '+id);
const excel = read('site/app/excel/page.tsx');
need(!/ManagementConclusion|Detailed conclusions/.test(excel), 'Excel route must not render detailed conclusions');
need(excel.indexOf('className="excel-live-filebar"') > 0 && excel.indexOf('className="excel-live-filebar"') < excel.indexOf('className="excel-live-viewer"') && excel.indexOf('className="excel-live-viewer"') < excel.indexOf('className="excel-model-grid"'), 'Excel preview must precede workbook selection');
need(/Standalone · Not Additive to Core P&amp;L/.test(p4) && /not additive to the core FY2025 company P&amp;L/.test(p4) && /SYNTHETIC REHEARSAL/.test(p4), 'Page 4 standalone boundary missing');
// Page 4 reads one governed FY2025 schedule for the portfolio, channels and accounts.
const p4DsoSource = p4.split('export default')[0];
const api = p4DsoSource.replace(/\s+/g, '');
const p4DsoScore = p4.match(/<Metric\b[^>]*\blabel="Portfolio DSO"[^>]*\/>/)?.[0] ?? '';
const p4Score = p4.split('</Section>').find((section) => section.includes('title="Profitability Scorecard"')) ?? '';
const p4DsoTable = p4.split('</Section>').find((section) => /\bchannelSummary\.map\s*\(/.test(section)) ?? '';
const p4DsoBasis = /\b(?:total\s+)?AR\s*[÷/]\s*(?:total\s+)?net sales\s*[×*]\s*365\b/i;
const page4Fields = {
  gross: 'gross_sales_vnd_mn', discounts: 'discounts_vnd_mn', rebates: 'rebates_vnd_mn',
  returns: 'returns_vnd_mn', net: 'net_sales_vnd_mn', cogs: 'cogs_vnd_mn', delivery: 'delivery_vnd_mn',
  support: 'customer_support_vnd_mn', contribution: 'contribution_vnd_mn', margin: 'contribution_margin_pct',
  ar: 'ar_balance_vnd_mn', dso: 'dso_days', wc: 'working_capital_cost_vnd_mn',
  after: 'contribution_after_wc_cost_vnd_mn', terms: 'payment_terms_days',
};
const sourceFields = p4DsoSource.match(/\bconst\s+amounts\s*=\s*\{([^{}]*)\}\s*as\s+const/)?.[1] ?? '';
const fieldTuple = /(\w+)\s*:\s*'([a-z_]+)'/g;
const fieldEntries = [...sourceFields.matchAll(fieldTuple)].map(([, name, column]) => [name, column]);
const fieldMap = new Map(fieldEntries);
need(/\bimport\s+customerSchedule\s+from\s+['"]\.\.\/\.\.\/data\/customer_profitability_synthetic\.csv\?raw['"]\s*;/.test(p4DsoSource) &&
  fieldEntries.length === Object.keys(page4Fields).length && fieldMap.size === fieldEntries.length &&
  sourceFields.replace(fieldTuple, '').replace(/[\s,]/g, '') === '' &&
  Object.entries(page4Fields).every(([name, column]) => fieldMap.get(name) === column) &&
  api.includes('constcustomers=readCustomers(customerSchedule);') &&
  api.includes("Object.entries(amounts).map(([key,col])=>[key,row[col]===''?NaN:Number(row[col])])") &&
  api.includes('rows.push({...values,id:row.customer_id,name:row.customer_name,channel:row.channel,strategic:row.strategic_flag') &&
  api.includes("sum(customers,keyasAmountKey)") &&
  p4.includes('Published FY2025 baseline commentary'),
  'Page 4 must bind the portfolio and account fields to the governed FY2025 synthetic CSV and label the fixed published commentary');
const p4DsoCalculation = /\bfunction\s+dsoDays\b[^{}]*\{[^{}]*\?\s*arBalance\s*\/\s*annualNetSales\s*\*\s*365\s*:\s*null\b/.test(p4DsoSource) &&
  api.includes('constportfolioDso=dsoDays(total.ar,total.net);') &&
  api.includes('constrows=customers.filter(c=>c.channel===channel);') &&
  api.includes("constnet=sum(rows,'net')") && api.includes("ar=sum(rows,'ar');") &&
  api.includes('dso:dsoDays(ar,net)');
const p4DsoDisplay = /Portfolio DSO\s*<strong>\s*\{\s*fmtDso\(\s*portfolioDso\s*\)\s*}\s*<\/strong>/.test(p4) &&
  /\bvalue=\{\s*fmtDso\(\s*portfolioDso\s*\)\s*}/.test(p4DsoScore) &&
  /<td>\s*\{\s*fmtDso\(\s*r\.dso\s*\)\s*}\s*<\/td>/.test(p4DsoTable) &&
  /<tr\b[^>]*\bclassName="total"[^>]*>[^]*?<td>\s*\{\s*fmtDso\(\s*portfolioDso\s*,\s*2\s*\)\s*}\s*<\/td>\s*<\/tr>/.test(p4DsoTable);
need(p4DsoCalculation && p4DsoDisplay && p4DsoBasis.test(p4DsoScore) && p4DsoBasis.test(p4DsoTable) &&
  !/\bAR[-\s]+weighted\b/i.test(p4DsoScore + p4DsoTable), 'Page 4 aggregate DSO basis or displayed source mismatch');
need(/\bAR Balance\s*<b>\{bn\(total\.ar\)\}bn<\/b>/.test(p4Score) &&
  /\bWC Cost\s*<b>\{bn\(total\.wc\)\}bn<\/b>/.test(p4Score) &&
  /label="After-WC Contribution"\s+value=\{bn\(total\.after\)\+"bn"\}/.test(p4Score) &&
  /\['Working-Capital Cost',\s*-total\.wc,\s*'down'\]\s*,\s*\['After-WC',\s*total\.after,\s*'start'\]/.test(p4) &&
  /const selected=customers\.find\(c=>c\.id===selectedId\b/.test(p4) &&
  /id="cust4-selected-account"[^]*?After-WC contribution VND\s+\{\(selected\.after\/1000\)\.toFixed\(3\)\}bn[^]*?DSO \{fmtDso\([^}]*?selected\.dso[^}]*?\)\}/.test(p4),
  'Page 4 cash and contribution evidence must read the same schedule in the scorecard, bridge and selected account');

// Independent source checks stay in force; confirm the rendered C06 expressions use these columns and units.
const [customerHeader, ...customerSource] = read('data/customer_profitability_synthetic.csv').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => line.split(','));
const c06Fields = ['customer_id', ...Object.values(page4Fields)];
const c06Schema = new Set(customerHeader).size === customerHeader.length && c06Fields.every(field => customerHeader.includes(field));
const c06Rows = customerSource.filter(row => row[customerHeader.indexOf('customer_id')] === 'C06');
const c06Sections = p4.split('</Section>').filter(section => section.includes('title="Account Review Case — C06"'));
const c06Section = c06Sections.length === 1 ? c06Sections[0] : '';
const c06Metrics = c06Section.match(/<div className="cust4-c06-metrics">([^]*?)<\/div>/)?.[1] ?? '';
const c06Shown = [...c06Metrics.matchAll(/<span>\s*([^<]+?)\s*<b>\s*([^<]+?)\s*<\/b>\s*<\/span>/g)];
const c06Numeric = (field) => {
  const raw = c06Rows[0]?.[customerHeader.indexOf(field)]?.trim();
  return raw && /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
};
const c06Ar = c06Numeric('ar_balance_vnd_mn');
const c06Net = c06Numeric('net_sales_vnd_mn');
const c06Dso = c06Numeric('dso_days');
const c06Wc = c06Numeric('working_capital_cost_vnd_mn');
const c06After = c06Numeric('contribution_after_wc_cost_vnd_mn');
const c06Terms = c06Numeric('payment_terms_days');
const c06Contribution = c06Numeric('contribution_vnd_mn');
const c06Valid = c06Schema && c06Rows.length === 1 && c06Rows[0].length === customerHeader.length &&
  [c06Ar,c06Net,c06Dso,c06Wc,c06After,c06Terms,c06Contribution].every(Number.isFinite) &&
  c06Ar >= 0 && c06Wc >= 0 && c06Net > 0 && c06Dso >= 0 && Number.isSafeInteger(c06Terms) && c06Terms >= 0 &&
  Math.abs(c06Dso - c06Ar / c06Net * 365) <= 0.02 &&
  Math.abs(c06Wc - c06Ar * 0.1) <= 0.5 && Math.abs(c06Contribution - c06Wc - c06After) <= 0.5;
need(c06Valid, 'Page 4 C06: expected one complete synthetic row with reconciled DSO and after-WC contribution');
need(/\bconst\s+c06\s*=\s*customers\.find\(\s*c\s*=>\s*c\.id\s*===\s*'C06'\s*\)/.test(p4) &&
  api.includes('constbn=(v:number)=>(v/1000).toFixed(1);') &&
  api.includes("constpercent=(part:number,base:number,digits=1)=>base>0?(part/base*100).toFixed(digits)+'%':'n/a';") &&
  /function\s+dsoDays\b/.test(p4DsoSource) &&
  /const\s+fmtDso[^]*?maximumFractionDigits:\s*digits[^]*?}d/.test(p4DsoSource),
  'Page 4 C06 must use its governed account, VND bn, days and contribution margin formatters');
const c06Bindings = [
  ['AR Balance', '{bn(c06.ar)}bn'], ['DSO', '{fmtDso(c06.dso,2)}'],
  ['WC Cost', '{(c06.wc/1000).toFixed(2)}bn'], ['After-WC Contribution', '{(c06.after/1000).toFixed(2)}bn'],
  ['After-WC Margin', '{percent(c06.after,c06.net,2)}'], ['Payment Terms', '{c06.terms}d'],
];
for (const [label, expected] of c06Bindings) {
  const cells = c06Shown.filter(([, key]) => key.trim() === label);
  const actual = cells.length === 1 ? cells[0][2].replace(/\s/g, '') : null;
  need(actual === expected, 'Page 4 C06 ' + label + ': must display the governed field, not a fixed or unrelated value');
}
const c06WaterfallFields = [
  ['Gross Sales', 'gross', 'start'], ['Discounts', 'discounts', 'down'], ['Rebates', 'rebates', 'down'],
  ['Returns', 'returns', 'down'], ['Net Sales', 'net', 'start'], ['COGS', 'cogs', 'down'],
  ['Delivery', 'delivery', 'down'], ['Support', 'support', 'down'], ['Contribution', 'contribution', 'start'],
];
const c06Amounts = c06WaterfallFields.map(([, field]) => c06Numeric(page4Fields[field]));
need(c06Amounts.every((n, i) => Number.isFinite(n) && (n >= 0 || c06WaterfallFields[i][1] === 'contribution')),
  'Page 4 C06 waterfall: source requires nine valid driver values in VND million');
const c06Waterfall = c06Section.match(/<div className="cust4-waterfall compact">\s*\{\s*([^]*?)\.map\(([^]*?)<\/div>\s*<div className="cust4-c06-metrics">/);
const c06BarTuple = /\[\s*'([^']+)'\s*,\s*(-?)c06\.(\w+)\s*,\s*'(start|down)'\s*\]/g;
const c06BarSeries = c06Waterfall?.[1] ?? '';
const c06Bars = [...c06BarSeries.matchAll(c06BarTuple)];
const c06BarView = c06Waterfall?.[2].replace(/\s/g, '') ?? '';
const c06BarShapeOk = c06BarSeries.replace(c06BarTuple, '_').replace(/\s/g, '') === '[_,_,_,_,_,_,_,_,_]' &&
  /\baside\s*=\s*"\(VND bn\)"/.test(c06Section) &&
  c06BarView.includes('className={`wf-col${tone}`}') &&
  c06BarView.includes("<b>{Number(value)<0?'(':''}{bn(Math.abs(Number(value)))}{Number(value)<0?')':''}</b></div><span>{label}</span>");
need(c06BarShapeOk, 'Page 4 C06 waterfall: require nine visible signed source bars in VND bn (one decimal)');
if (c06BarShapeOk) {
  for (const [i, [label, field, tone]] of c06WaterfallFields.entries()) {
    const [, shownLabel, sign, shownField, shownTone] = c06Bars[i];
    need(shownLabel === label && shownField === field && shownTone === tone && sign === (tone === 'down' ? '-' : ''),
      'Page 4 C06 waterfall ' + label + ': expected its own signed governed driver, not a fixed or unrelated value');
  }
}
need(/no plant BOM, purchase-order or production-hour evidence is claimed/.test(p5), 'Page 5 plant-evidence boundary missing');
need(d5.inventory?.slowMovingCount === 3 && JSON.stringify(d5.inventory.slowMovingRows.map((r) => r.sku).sort()) === JSON.stringify(['SKU018','SKU034','SKU035']), 'Page 5 source-driven slow-moving inventory mismatch');
need(/page5-costing\.json/.test(p5) && !/72\.8 days/.test(p5) && !/SKU033.*SKU033/s.test(p5), 'Page 5 still contains stale inventory snapshot');
need(/Non-payroll share of increase/.test(p6) && /Non-payroll Share <b>15.9%/.test(p6), 'Page 6 OPEX share semantics mismatch');
need(!/Actuals \/ Modeled \/ Simulated/.test(p7) && /Simulated \/ Derived \+ Stress Rehearsal/.test(p7), 'Page 7 evidence label mismatch');
const cashFloorTrigger = p7.match(/<tr>\s*<td>Month-end cash<\/td>\s*<td[^>]*>([^<]+)<\/td>/)?.[1] ?? '';
const cashTriggerTerms = new Set(cashFloorTrigger.toLowerCase().split(/\W+/));
need(['below', 'modeled', 'floor', 'scenario', 'month'].every(term => cashTriggerTerms.has(term)) && !/\d/.test(cashFloorTrigger),
  'Page 7 cash trigger must compare the same scenario/month against its modeled floor, not a fixed amount');
need(d8.historicalBacktest?.status === 'PASS' && d8.historicalBacktest?.evidenceClass === 'SIMULATED_HISTORICAL_BACKTEST', 'Page 8 historical backtest contract mismatch');
need(/Historical Out-of-Sample Forecast Backtest/.test(p8) && /SIMULATED_HISTORICAL_BACKTEST/.test(p8) && /Live Accuracy Gate<\/b>OPEN/.test(p8) && !/Favorable assumptions proven/.test(p8), 'Page 8 display/wording mismatch');
need(d9.historicalBacktest?.status === 'PASS' && d9.gateA === 'OPEN', 'Page 9 evidence contract mismatch');
need(/VNFINANCE-FPA-v1.1.1/.test(p9) && /SIMULATED_HISTORICAL_BACKTEST/.test(p9) && /CLOSED CONTROL/.test(p9) && !/OPEN CONTROL · Add `evidence_class_aliases\.csv`/.test(p9) && !/Power BI/.test(p9), 'Page 9 release/evidence content stale');
need(d10.forecastBacktest?.status === 'PASS' && d10.controls.some((x) => x.label === 'Historical OOS' && x.status === 'PASS') && d10.controls.some((x) => x.label === 'Live Gate A' && x.status === 'OPEN'), 'Page 10 forecast controls mismatch');
// Page 10 renders monthly forecast net-revenue bars only. Annual Base GM is a separate KPI.
const p10Performance = p10.match(/<article className="p10-card p10-performance">([\s\S]*?)<\/article>/)?.[1] ?? '';
const p10Chart = p10Performance.match(/<div className="p10-chart"([^>]*)>([\s\S]*?)<div className="p10-trend-note">/);
const p10ForecastMap = p10.match(/\bconst\s+trend\s*=\s*page2\.monthly\.map\(\(m\)\s*=>\s*\(\{([^}]+)\}\)\)/)?.[1] ?? '';
const p10AccessibleRevenue = /\brole="img"/.test(p10Chart?.[1] ?? '') &&
  /\baria-label="Monthly FY2025 forecast net revenue in VND billion"/.test(p10Chart?.[1] ?? '');
const p10RevenueBars = /\btrend\.map\(/.test(p10Chart?.[2] ?? '') && /\bm\.revenue\s*\/\s*maxRev\b/.test(p10Chart?.[2] ?? '');
const p10OverclaimsTrend = /forecast gross[- ]margin (?:line|series|trend)|Gross Margin\s*·\s*forecast comparator trend|className="dot gold"/i.test(p10Performance) ||
  /\bm\.margin\b|<(?:svg|polyline|path)\b/.test(p10Chart?.[2] ?? '');
need(/Historical OOS/.test(p10) && /Live Gate A/.test(p10) &&
  /import page2 from '\.\.\/data\/generated\/page2-performance\.json'/.test(p10) &&
  /Monthly FY2025 forecast net revenue/.test(p10Performance) &&
  /\brevenue:\s*m\.forecast\.revenue\s*(?:,|$)/.test(p10ForecastMap) &&
  p10AccessibleRevenue && p10RevenueBars && !p10OverclaimsTrend &&
  !/m\.actual\.ebitdaProxy\s*\/\s*m\.actual\.revenue/.test(p10), 'Page 10 forecast trend basis mismatch');
if (fail.length) { console.error(fail.join(String.fromCharCode(10))); process.exit(1); }
console.log('PASS: website Page 1-10 content alignment');
