'use client';
import ManagementConclusion from './finance-conclusions';

import { AlertTriangle, ArrowRight, BarChart3, CheckCircle2, Database, FileCheck2, GitBranch, Link2, Network, ShieldAlert, ShieldCheck, Target, WalletCards } from 'lucide-react';
import linkQa from '../data/generated/recruiter-link-qa.json';
import forecastData from '../data/generated/page8-forecast.json';
import commercialData from '../data/generated/page3-commercial.json';
import dashboardSnapshot from '../data/dashboard_snapshot.json';

const linkQaStatus = linkQa.overall_status === 'PASS' || linkQa.overall_status === 'FAIL' ? linkQa.overall_status : 'UNKNOWN';
const linkQaTimestamp = typeof linkQa.generated_on === 'string' ? Date.parse(linkQa.generated_on) : NaN;
const linkQaIso = Number.isFinite(linkQaTimestamp) ? new Date(linkQaTimestamp).toISOString() : null;
const linkQaDetail = linkQaIso && linkQaIso === linkQa.generated_on ? `Recorded ${linkQaIso.slice(0, 10)} UTC` : 'Snapshot date unavailable';
const linkQaSource = typeof linkQa.source_sha === 'string' && /^[0-9a-f]{40}$/i.test(linkQa.source_sha) ? linkQa.source_sha.slice(0, 8) : null;

const evidenceClasses = [
  ['OBSERVED', 'Reported public-filing observation', 'Public-company subject area', 'Allowed with source'],
  ['DERIVED', 'Calculated from approved inputs', 'Gross margin %, KPI ratios', 'Allowed with lineage'],
  ['SIMULATED', 'Modeled based on assumptions', 'FY2025 operating / planning data', 'Visible disclosure'],
  ['SIMULATED_HISTORICAL_BACKTEST', 'Rolling-origin out-of-sample evidence on simulated history', '1M / 3M / 6M revenue backtest', 'Allowed with synthetic-history boundary'],
  ['ASSUMPTION', 'Planning assumption', 'Revenue growth, scenarios', 'Assumption badge'],
  ['PROXY', 'Explicit proxy metric', 'EBITDA proxy, DIO proxy', 'Proxy label required'],
  ['SYNTHETIC', 'Strategic rehearsal / educational data', 'Standalone 24-customer', 'No employer-impact claim'],
  ['OPEN GATE', 'Evidence not yet available', 'Real forecast accuracy', 'Never suppress'],
];
const metrics = [
  ['REV_NET', 'Revenue', 'Gross Sales − Discounts − Returns − Rebates − Voucher Support', 'VND bn', 'SIMULATED'],
  ['GROSS_PROFIT', 'Gross Profit', 'REV_NET − COGS', 'VND bn', 'DERIVED'],
  ['GROSS_MARGIN', 'Gross Margin', 'Gross Profit / REV_NET', '%', 'DERIVED'],
  ['EBITDA_PROXY', 'EBITDA Proxy', 'Gross Profit − Controllable OPEX', 'VND bn', 'PROXY'],
  ['CONTRIBUTION', 'Contribution', 'REV_NET − COGS − Fees − Trade Spend − Fulfilment', 'VND bn', 'DERIVED'],
  ['CCC', 'Cash Conversion Cycle', 'DSO + DIO − DPO', 'days', 'PROXY_DERIVED'],
];
const controls = [
  ['CTRL-D01', 'Invoice Unit / Price Identity', 'Corrected units × unit price = gross sales per invoice line', 'PASS', 'Before gross-to-net deductions'],
  ['CTRL-D02', 'Channel-Month COGS Reconciliation', 'Compare corrected COGS in sales with COGS in the cost fact by channel and month', 'PASS', 'Within VND 1 tolerance'],
  ['CTRL-D03', 'Product / Customer / Channel Mapping', 'Consistent master-data mapping', 'PASS', 'Validated'],
  ['CTRL-D04', 'Portfolio Balance Convention', 'AR, inventory, AP balance logic', 'PASS', 'Reconciled'],
  ['CTRL-D05', 'Historical Actual / Scenario Separation', 'Assumption: scenario fact tables are intended to remain separate.', 'DESIGN', 'No leakage test here'],
  ['CTRL-F01', 'Historical OOS Backtest', 'Rolling-origin backtest uses information available at each origin', 'PASS', 'Simulated-history evidence only'],
  ['CTRL-G01', 'Gate A Forecast Snapshot', 'Genuine internal forecast evidence', 'OPEN', 'Requires input'],
];
const controlCount = (status: string) => controls.filter((row) => row[3] === status).length;
const commercialBasis = (netRevenue: number, contribution: number) => {
  const cm = netRevenue > 0 ? contribution / netRevenue * 100 : null;
  return `VND ${netRevenue.toFixed(3)}bn net revenue · VND ${contribution.toFixed(3)}bn contribution · ${cm === null ? 'CM unavailable' : `${cm.toFixed(2)}% CM`}`;
};
const { channels, canonical, totals } = commercialData;
const channelsWithCM = channels.filter(({ netRevenue, contribution, hurdle }) => Number.isFinite(netRevenue) && netRevenue > 0 && Number.isFinite(contribution) && Number.isFinite(hurdle));
const belowHurdle = channelsWithCM.filter(({ netRevenue, contribution, hurdle }) => contribution / netRevenue * 100 < hurdle).length;
const firstHurdle = channelsWithCM[0]?.hurdle;
const gateLabel = firstHurdle !== undefined && channelsWithCM.every(({ hurdle }) => hurdle === firstHurdle)
  ? `the ${firstHurdle}% CM hurdle` : 'their channel CM hurdles';
const ledgerGateSummary = channelsWithCM.length > 0 && channelsWithCM.length === channels.length
  ? `${belowHurdle} of ${channels.length} channels below ${gateLabel}.`
  : 'Check individual channel CM before applying the hurdle.';
// Page 7 publishes this series in VND million. Use the full FY2026 Downside cohort,
// not the December capsule (which represents year-end, not necessarily the trough).
function downsideCashTrough() {
  const downside = Array.isArray(dashboardSnapshot.liquidity)
    ? dashboardSnapshot.liquidity.filter(row => row?.scenario === 'Downside') : [];
  const months = new Set(downside.map(row => row.month));
  const complete = downside.length === 12 && months.size === 12 &&
    Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`).every(month => months.has(month));
  if (!complete || downside.some(row => !Number.isFinite(row.endingCash) || !Number.isFinite(row.minCashPolicy))) return null;
  const lowest = downside.reduce((low, row) => row.endingCash < low.endingCash ||
    (row.endingCash === low.endingCash && row.month < low.month) ? row : low);
  return { ...lowest, tied: downside.some(row => row.month !== lowest.month && row.endingCash === lowest.endingCash) };
}
const cashTrough = downsideCashTrough();
// Keep the series' 0.01m precision visible if a value is just below its floor.
const cashBn = new Intl.NumberFormat('en', { minimumFractionDigits: 3, maximumFractionDigits: 5 });
const fmtVndBn = (value: number) => `${cashBn.format(value === 0 ? 0 : value / 1000)}bn`;
const troughMonth = cashTrough ? new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  .format(new Date(`${cashTrough.month}-01T00:00:00Z`)) : null;
const boundaries = [
  ['1–3', 'Canonical FY2025 Base scenario', commercialBasis(canonical.revenue, canonical.contribution), 'Core P&L ties within this scenario; its CM does not clear individual channel gates.', 'PASS'],
  ['3', 'Detailed FY2025 channel ledger (simulated)', commercialBasis(totals.revenue, totals.contribution), <>Non-additive to Base. {ledgerGateSummary} <a href="#commercial">Page 3 channel economics</a>.</>, 'SCOPE ONLY'],
  ['4', 'Standalone 24-customer rehearsal', 'Net Sales 256.287bn', 'Not additive to Pages 1–3', 'PASS'],
  ['5', 'Standalone 36-SKU costing rehearsal', 'Modeled Actual COGS 6.6076bn', 'Not same as Page 2 COGS 55.5988bn', 'PASS'],
  ['6', 'Resource-planning OPEX layer', 'Planning 14.5155bn vs core 14.0194bn', 'Open bridge +496.1m', 'OPEN'],
  ['7', '12-SKU final_v1 inventory', 'Inventory 8.753bn', 'Do not mix with Page 5 36-SKU layer', 'PASS'],
  ['7', 'FY2026 liquidity stress rehearsal', cashTrough
    ? `Downside min closing cash ${fmtVndBn(cashTrough.endingCash)} (${cashTrough.tied ? 'first reached ' : ''}${troughMonth}) · Same-month floor ${fmtVndBn(cashTrough.minCashPolicy)}`
    : 'Downside minimum not available', cashTrough
    ? `Separate from Page 8. Cash at the trough is ${cashTrough.endingCash < cashTrough.minCashPolicy ? 'below' : 'at or above'} its modeled floor.`
    : 'Separate from Page 8. Requires all 12 modeled Downside closing cash and floor values.', cashTrough ? 'SCOPE ONLY' : 'OPEN'],
  ['8', 'FY2026–FY2028 plan rehearsal', 'Minimum cash guardrail 8.0bn', 'Do not mix with Page 7 stress policy', 'PASS'],
  ['Public', 'Observed / calculated public-company lane', 'Separate subject area', 'No VietNova operating fact tie', 'PASS'],
];
const claims = [
  ['Forecast accuracy', 'OPEN', 'Approved pre-close forecast + post-close actuals', 'Gate A'],
  ['Realized savings', 'OPEN', 'Realization evidence', 'No synthetic savings claim'],
  ['SAP production experience', 'OPEN', 'Personal employment evidence', 'Rehearsal only'],
  ['Statutory EBITDA', 'N/A', 'Not in scope', 'Use EBITDA Proxy'],
  ['Full M&A model', 'OPEN', 'Diligence / purchase accounting evidence', 'Screening rehearsal only'],
  ['Public peer rank', 'OPEN', 'Approved comparable basis', 'No unsupported rank'],
];
const exceptions = [
  ['OPEN-01', 'EXTERNAL_EVIDENCE', 'No genuine internal forecast + post-close actual', 'Live forecast accuracy blocked', 'Capture approved evidence', 'OPEN'],
  ['OPEN-02', 'INTERNAL_RECONCILIATION', 'Page 6 OPEX bridge +496.1m', 'Planning vs core OPEX differs', 'Create OPEX reconciliation', 'OPEN'],
  ['OPEN-03', 'SEMANTIC_GOVERNANCE', 'Evidence taxonomy aliases registered', 'Naming consistency', 'Keep canonical aliases in registry', 'CLOSED'],
  ['OPEN-04', 'SEMANTIC_GOVERNANCE', 'Working-capital proxy labels aligned', 'Metric naming alignment', 'Keep public label DIO Proxy', 'CLOSED'],
  ['OPEN-05', 'RELEASE_REFRESH', 'Fresh route, built-output and public-link QA', 'No stale navigation assertion', 'Maintain final link QA report', 'CLOSED'],
  ['OPEN-06', 'RELEASE_IDENTITY', 'source freeze and metadata roles separated', 'Unambiguous release traceability', 'Keep stable source/metadata roles explicit; resolve live HEAD at runtime', 'CLOSED'],
];
const navigator = [
  ['Project Status', 'data/governance/project_status_nonbi.json', 'PASS'], ['Finance Metric Registry', 'data/governance/finance_metric_registry.csv', 'PASS'],
  ['Unit Contract', 'schemas/unit_contract.csv', 'PASS'], ['Finance Model Source Manifest', 'data/finance_model/final_v1/source_manifest.csv', 'PASS'],
  ['Source Controls', 'data/finance_model/final_v1/source_control.csv', 'PASS'], ['Claim Registry', 'data/governance/claim_registry.csv', 'OPEN'],
  ['Release Gate', 'reports/NON_POWERBI_RELEASE_GATE_2026-09-01.json', 'PASS'], ['Scope Boundary QA', 'reports/NONBI_SCOPE_BOUNDARY_QA_2026-09-02.json', 'PASS'],
  ['Recruiter Link QA snapshot', 'reports/RECRUITER_SITE_LINK_QA_FINAL.json', linkQaStatus], ['Release Manifest', 'reports/NONBI_RELEASE_MANIFEST_2026-09-02.md', 'PASS'],
  ['Three-Year Plan', 'data/planning/three_year_operating_plan.csv', 'PASS'], ['FY2026 Plan Build Checks (24 rows)', 'data/planning/operating_plan_reconciliation.csv', 'PASS'],
];

const supportingDocumentsId = 'evidence-supporting-documents';
function jumpToSupportingDocuments() {
  const heading = document.getElementById(supportingDocumentsId);
  if (!heading) return;
  heading.focus({ preventScroll: true });
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'auto';
  heading.scrollIntoView({ block: 'center', behavior });
}
function S({ n, title, aside, headingId, children }: { n: number; title: string; aside?: React.ReactNode; headingId?: string; children: React.ReactNode }) { return <section className="e9-section"><div className="e9-title"><h2 id={headingId} tabIndex={headingId ? -1 : undefined}><span>{n}</span>{title}</h2>{aside && <em>{aside}</em>}</div>{children}</section>; }
function Status({ children, tone = 'pass' }: { children: React.ReactNode; tone?: string }) { return <span className={`e9-status ${tone}`}>{children}</span>; }
function Hero() { return <div className="e9-hero"><div><div className="e9-kicker">MODEL CONTROLS &amp; GOVERNANCE</div><h1>Trusted Analysis.<br />Transparent Foundations.</h1><p>Review data sources, model checks and reporting controls.</p><div className="e9-actions"><a href="#forecast">← Back to Forecast</a><button type="button" aria-controls={supportingDocumentsId} onClick={jumpToSupportingDocuments}>View Project Documentation <ArrowRight size={14} /></button></div></div><aside className="e9-release-card"><b><span className="e9-live-dot" /> PROJECT STATUS</b><strong>RECRUITER READY</strong><small>(Gate A Input-Gated)</small><hr /><b><FileCheck2 size={17} /> LAST UPDATED</b><span>Sep 8, 2026</span><hr /><b><Database size={17} /> DATA COVERAGE</b><span>FY2022 – FY2028</span><hr /><b><ShieldCheck size={17} /> ENVIRONMENT</b><span>Simulated / Analytical</span><hr /><b><BarChart3 size={17} /> HISTORICAL OOS</b><span>PASS · 1M / 3M / 6M</span></aside></div>; }
function Scorecard() { const cards = [['CORE FINANCE QA', '55 / 55', 'PASS', 'pass'], ['RELEASE FILE GATE', '52 / 52', 'PASS', 'pass'], ['RECRUITER LINK QA', linkQaStatus, linkQaDetail, linkQaStatus === 'PASS' ? 'pass' : 'open'], ['SCOPE BOUNDARY', '18 / 18', 'PASS', 'pass'], ['SOURCE / FORECAST CONTROLS', `${controlCount('PASS')} PASS`, `${controlCount('DESIGN')} DESIGN · ${controlCount('OPEN')} OPEN`, 'warn'], ['GATE A', 'OPEN', 'External Evidence', 'open']]; return <><div className="e9-scorecard">{cards.map(([label, value, detail, tone]) => <div key={label} className={tone}>{label === 'RECRUITER LINK QA' && linkQaStatus !== 'PASS' ? <AlertTriangle size={26} color="#a36b0e" /> : <CheckCircle2 size={26} />}<small>{label}</small><strong>{value}</strong><span>{detail}</span></div>)}</div><div className="e9-message"><ShieldCheck size={18} />Core, file and scope-boundary results refer to the documented release. Link QA records the checks {linkQaSource ? `for source ${linkQaSource}` : 'for an unspecified source revision'}. It does not verify current links. Gate A remains open.</div></>; }
function Architecture() { const nodes = [['SOURCE DATA', 'CSV / Excel', Database], ['DATA PROCESSING', 'Clean · Transform', Network], ['FINANCE MODEL', 'Calculations', WalletCards], ['ANALYSIS LAYER', 'Charts · KPIs', BarChart3], ['WEBSITE', 'Pages 1–10', Target]] as const; return <div className="e9-architecture"><div className="e9-pipeline">{nodes.map(([name, sub, Icon], i) => <div key={name} className="e9-pipeline-node"><Icon size={23} /><b>{name}</b><small>{sub}</small>{i < nodes.length - 1 && <ArrowRight size={17} />}</div>)}</div><div className="e9-lanes"><div><b>Operating-finance lane</b><span>SIMULATED source data → DERIVED schedules → P&amp;L / Commercial / Costing / WC / Forecast → management decisions</span></div><div><b>Public-company lane</b><span>Public filings → OBSERVED / CALCULATED_PUBLIC → separate public-company analysis</span></div><div><b>Appendix / archived lane</b><span>SYNTHETIC_REHEARSAL valuation appendices remain outside the operating-finance truth set</span></div></div><div className="e9-architecture-note"><CheckCircle2 size={18} />Controlled synthetic inputs flow through a unit contract and metric registry into finance decision modules, management outputs and the final release gate.</div></div>; }
function Classification() { return <div className="e9-two"><div className="e9-card e9-table-wrap"><table className="e9-table"><thead><tr><th>Class</th><th>Description</th><th>Example</th><th>Public Usage</th></tr></thead><tbody>{evidenceClasses.map((r) => <tr key={r[0]}><td><Status tone={r[0] === 'OPEN GATE' ? 'open' : r[0] === 'ASSUMPTION' ? 'warn' : r[0] === 'OBSERVED' ? 'blue' : 'pass'}>{r[0]}</Status></td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div><div className="e9-card"><h3>Taxonomy normalization</h3><div className="e9-alias"><span>Current raw class</span><b>PROXY_DERIVED</b><ArrowRight size={17} /><span>Canonical class</span><b>PROXY</b></div><p>PROXY_DERIVED is a calculated proxy metric. Its governance alias is already registered; keep the public proxy label and derivation lineage visible.</p><div className="e9-mini-note"><CheckCircle2 size={16} />CLOSED CONTROL · PROXY_DERIVED and CALCULATED_PUBLIC aliases are registered in governance; keep their public labels explicit.</div></div></div>; }
function MetricGovernance() { return <div className="e9-two"><div className="e9-card e9-table-wrap"><h3>Metric registry excerpt</h3><table className="e9-table"><thead><tr><th>Metric</th><th>Business definition / formula</th><th>Unit</th><th>Evidence</th></tr></thead><tbody>{metrics.map((r) => <tr key={r[0]}><td><b>{r[1]}</b><small>{r[0]}</small></td><td>{r[2]}</td><td>{r[3]}</td><td>{r[4]}</td></tr>)}</tbody></table></div><div className="e9-card"><h3>Unit contract</h3><div className="e9-unit-list"><span><b>Revenue</b><i>VND</i><strong>VND bn</strong></span><span><b>Contribution</b><i>VND</i><strong>VND bn</strong></span><span><b>OPEX</b><i>VND</i><strong>VND bn</strong></span><span><b>DSO / DIO Proxy / DPO</b><i>days</i><strong>days</strong></span></div><p className="e9-note">No hidden source scaling. Money fields use source unit VND with scale factor 1; website display converts to VND mn / VND bn.</p><div className="e9-formula"><b>Mandatory EBITDA rule</b><span>EBITDA Proxy = Gross Profit − Controllable OPEX</span><small>Non-statutory · proxy label required · never hard-code margin independently.</small></div></div></div>; }

function ForecastContractSummary() {
  const labels = [['BASE', 'Base'], ['UPSIDE', 'Upside'], ['DOWNSIDE', 'Downside']] as const;
  return <div className="e9-recon-grid" aria-label="FY2026 simulated EBITDA proxy by scenario">
    {labels.map(([id, label]) => {
      const rows = forecastData.longRangeOutlook.filter(row => row.year === '2026' && row.scenario === id);
      const value = rows.length === 1 ? rows[0].ebitda : null;
      const available = typeof value === 'number' && Number.isFinite(value);
      return <div key={id}>
        <b>FY2026 {label}</b>
        <strong>{available ? `${value.toFixed(3)}bn` : 'Not available'}</strong>
        <small>Simulated EBITDA proxy · VND</small>
      </div>;
    })}
  </div>;
}

// These are the bytes recorded in the archived manifest, not live draft digests.
const archivedManifestLink = 'https://github.com/susayold/commercial-finance-profitability-analytics/blob/cf6b8ed454551196a45748b4628fa8106af8057d/reports/NONBI_RELEASE_MANIFEST_2026-09-02.md#file-hashes';
const archivedArtifactDigests = [
  ['Recruiter Metric Snapshot', '4F353BEC882B6A8E998F05E9DA5A77787BDBB24FB6A644FA3066D3111CD568A6'],
  ['final_v1 Source Manifest', 'DAFE1B0D0249B39742A89996BF0A4C14C5EBCB8D421E105F343E74232E915EFB'],
  ['Three-Year Operating Plan', '3E2AAF7189C3C81F883ECB0FF6563570B94DD266BAE4A0883D699007CD43DDC8'],
  ['Case Summary PDF', '837024C9E4809A8ACFCA897AF3D8B3B2DE7803484ADC979DF0C931858BA9D52D'],
] as const;

function ArchivedReleaseDigests() {
  return <div className="e9-hash-card">
    <h3>Archived release manifest · 2 Sep 2026</h3>
    <small>These recorded SHA-256 digests are not verification of the current draft. A checksum is specific to exact file bytes, including line endings.</small>
    <details>
      <summary>Show four archived SHA-256 digests</summary>
      {archivedArtifactDigests.map(([name, sha]) => <p key={name} style={{ display: 'grid', gap: 4 }}>
        <b>{name}</b><code style={{ overflowWrap: 'anywhere' }}>{sha}</code>
      </p>)}
    </details>
    <small><a href={archivedManifestLink} target="_blank" rel="noreferrer">Open archived file hashes</a></small>
    <small>Link QA is historical and must be refreshed after the Page 1–10 redesign.</small>
  </div>;
}

export default function EvidencePageNine() { return <div className="e9-page"><Hero /><main className="e9-main"><div className="e9-context"><span><b>Release</b>VNFINANCE-FPA-v1.1.1</span><span><b>Current Period</b>FY2025</span><span><b>Core Status</b>PASS</span><span><b>External Status</b>Input-Gated</span><span><b>Active Scope</b>FP&amp;A / Commercial Finance</span><span><b>Historical OOS</b>PASS</span><span><b>Live Gate A</b>OPEN</span></div><div className="e9-notice"><ShieldAlert size={20} /><div><strong>CONTROLLED PORTFOLIO RELEASE</strong><p>Core FP&amp;A validation is passing for the documented synthetic / derived scope. Live forecast accuracy and other employer-impact claims remain blocked until genuine external evidence is supplied.</p><small>Historical OOS evidence is valid only on simulated history; live company accuracy remains blocked by Gate A.</small></div></div><S n={1} title="Trust & Release Scorecard"><Scorecard /></S><S n={2} title="Data Lineage & Model Architecture" aside="Input → Contract → Model → Decision → Output → QA"><Architecture /></S><S n={3} title="Data Classification" aside="What does each number represent?"><Classification /></S><S n={4} title="Metric Definitions & Unit Governance"><MetricGovernance /></S><S n={5} title="Model Control & Reconciliation Matrix" aside={`${controlCount('PASS')} PASS + ${controlCount('DESIGN')} DESIGN + ${controlCount('OPEN')} OPEN`}><div className="e9-card e9-table-wrap"><table className="e9-table"><thead><tr><th>Control ID</th><th>Control</th><th>Description</th><th>Status</th><th>Reviewer Meaning</th></tr></thead><tbody>{controls.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}</td><td>{r[2]}</td><td><Status tone={r[3] === 'PASS' ? 'pass' : r[3] === 'DESIGN' ? 'warn' : 'open'}>{r[3]}</Status></td><td>{r[4]}</td></tr>)}</tbody></table><ForecastContractSummary /></div></S><S n={6} title="Cross-Page Scope Boundary Register" aside="Different universes are not forced into false reconciliations"><div className="e9-card e9-table-wrap"><table className="e9-table"><thead><tr><th>Page</th><th>Universe</th><th>Headline Basis</th><th>Reconciliation Policy</th><th>Status</th></tr></thead><tbody>{boundaries.map((r, i) => <tr key={`${r[0]}-${i}`}><td><b>{r[0]}</b></td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td><td><Status tone={r[4] === 'OPEN' ? 'open' : r[4] === 'SCOPE ONLY' ? 'slate' : 'pass'}>{r[4]}</Status></td></tr>)}</tbody></table></div></S><S n={7} title="Claim Governance & Open Gates"><div className="e9-two"><div className="e9-card e9-table-wrap"><table className="e9-table"><thead><tr><th>Claim</th><th>Status</th><th>Evidence Required</th><th>Public Policy</th></tr></thead><tbody>{claims.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td><Status tone={r[1] === 'OPEN' ? 'open' : r[1] === 'ARCHIVED' ? 'slate' : r[1] === 'N/A' ? 'muted' : 'pass'}>{r[1]}</Status></td><td>{r[2]}</td><td>{r[3]}</td></tr>)}</tbody></table></div><div className="e9-gate-card"><b><AlertTriangle size={19} /> GATE A · OPEN</b><h3>Live forecast accuracy remains blocked.</h3><p>Required: approved internal pre-close forecast snapshot plus post-close actuals. Current state is <strong>PENDING_EXTERNAL_INPUT</strong>.</p><div><span>Candidate personalization</span><Status tone="warn">INPUT-GATED</Status></div></div></div></S><S n={8} title="QA, Release & Artifact Integrity"><div className="e9-integrity"><div className="e9-qa-grid"><div><strong>55 / 55</strong><span>Core Finance QA</span><Status>PASS</Status></div><div><strong>52 / 52</strong><span>Release File Gate</span><Status>PASS</Status></div><div><strong>42 / 42</strong><span>Historical Link QA</span><Status>PASS*</Status></div><div><strong>18 / 18</strong><span>Scope Boundary QA</span><Status>PASS</Status></div></div><ArchivedReleaseDigests /></div></S><S n={9} title="Open Exceptions & Required Fixes"><div className="e9-card e9-table-wrap"><table className="e9-table"><thead><tr><th>ID</th><th>Type</th><th>Issue</th><th>Impact</th><th>Required Action</th><th>Status</th></tr></thead><tbody>{exceptions.map((r) => <tr key={r[0]}><td><b>{r[0]}</b></td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td><td>{r[4]}</td><td><Status tone={r[5] === 'OPEN' ? 'open' : 'warn'}>{r[5]}</Status></td></tr>)}</tbody></table></div></S><S n={10} title="Supporting Documents" aside="Inspect the underlying contract" headingId={supportingDocumentsId}><div className="e9-nav-grid">{navigator.map((r) => <a key={r[0]} href={`https://github.com/susayold/commercial-finance-profitability-analytics/blob/cf6b8ed454551196a45748b4628fa8106af8057d/${r[1]}`} target="_blank" rel="noreferrer"><FileCheck2 size={18} /><span><b>{r[0]}</b><small>{r[1]}</small></span><Status tone={r[2] === 'OPEN' || r[2] === 'FAIL' || r[2] === 'UNKNOWN' ? 'open' : r[2] === 'HISTORICAL' ? 'warn' : 'pass'}>{r[2]}</Status><ArrowRight size={14} /></a>)}</div></S><ManagementConclusion report="controls" /></main><footer className="e9-footer"><ShieldCheck size={17} /><span>CONTROL BOUNDARY · Operating finance: SIMULATED / DERIVED · Public-company analysis: OBSERVED / CALCULATED_PUBLIC · Strategic appendices: SYNTHETIC_REHEARSAL · Live accuracy: PENDING_EXTERNAL_INPUT</span></footer></div>; }
