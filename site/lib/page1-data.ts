import { page1Scenarios } from './page1-scenarios.mjs';

export type Page1Scenario = {
  name: 'Base' | 'Upside' | 'Downside';
  revenue: number;
  grossProfit: number;
  ebitdaProxy: number;
  ebitdaMargin: number;
  contribution: number;
  ccc: number;
};

type ExecutiveQuestionRoute = 'performance' | 'commercial' | 'profitability' | 'cash' | 'forecast';

export const page1Data = {
  ...page1Scenarios,
  company: 'VietNova Consumer JSC',
  decision: {
    title: 'Approve the Base plan with cash gates.',
    body: 'Maintain the Base case while profitability and cash-conversion guardrails remain intact; escalate to downside actions when operating thresholds are breached.',
  },
  actions: [
    { id: 'REC-01', title: 'Review proposed promotion reallocation', icon: 'tag', owner: 'Commercial Finance', anchor: 'VND 4.35bn fixed envelope; VND 55m modeled for the full proposal', guardrail: 'Hold the proposed VND 100m Modern Trade increase (24.71% channel CM). Require promotion ROI ≥ 25% and channel CM ≥ 25% before releasing increases.', review: 'Next monthly close', evidence: 'SIMULATED_DERIVED' },
    { id: 'REC-02', title: 'Stop negative promotions', icon: 'stop', owner: 'Revenue Growth Manager', anchor: '4 negative-contribution cases', guardrail: 'ROI ≥ 25%', review: 'Post-promotion review', evidence: 'SIMULATED_DERIVED' },
    { id: 'REC-04', title: 'Collect overdue accounts', icon: 'user', owner: 'AR Lead', anchor: 'CCC Base 54d vs Downside 68d', guardrail: 'DSO ≤ Base + 5 days', review: 'Weekly cash call', evidence: 'PROXY_DERIVED' },
    { id: 'REC-05', title: 'Reduce slow-SKU inventory', icon: 'box', owner: 'Supply-chain Finance', anchor: 'Downside CCC deterioration = +14 days', guardrail: 'Service level ≥ 95%', review: 'Weekly S&OP', evidence: 'PROXY_DERIVED' },
  ],
  questions: [
    ['What is driving the P&L outcome?', 'Performance', 'performance'],
    ['Which channels and promotions create economic value?', 'Commercial', 'commercial'],
    ['Which customers destroy value after working-capital cost?', 'Profitability', 'profitability'],
    ['Where is cash trapped?', 'Cash & Working Capital', 'cash'],
    ['What would move the plan into Upside or Downside?', 'Forecast', 'forecast'],
  ] satisfies readonly [question: string, label: string, route: ExecutiveQuestionRoute][],
} as const;

export const page1Derived = {
  grossMargin: page1Data.base.grossProfit / page1Data.base.revenue * 100,
  contributionMargin: page1Data.base.contribution / page1Data.base.revenue * 100,
  upsideRevenueDelta: page1Data.upside.revenue - page1Data.base.revenue,
  upsideRevenuePct: (page1Data.upside.revenue / page1Data.base.revenue - 1) * 100,
  upsideEbitdaDelta: page1Data.upside.ebitdaProxy - page1Data.base.ebitdaProxy,
  upsideEbitdaPct: (page1Data.upside.ebitdaProxy / page1Data.base.ebitdaProxy - 1) * 100,
  upsideContributionDelta: page1Data.upside.contribution - page1Data.base.contribution,
  downsideRevenueDelta: page1Data.downside.revenue - page1Data.base.revenue,
  downsideRevenuePct: (page1Data.downside.revenue / page1Data.base.revenue - 1) * 100,
  downsideEbitdaDelta: page1Data.downside.ebitdaProxy - page1Data.base.ebitdaProxy,
  downsideEbitdaPct: (page1Data.downside.ebitdaProxy / page1Data.base.ebitdaProxy - 1) * 100,
  downsideContributionDelta: page1Data.downside.contribution - page1Data.base.contribution,
};
