import recruiterSnapshot from '../data/recruiter_metric_snapshot.json' with { type: 'json' };

/**
 * @param {'BASE' | 'UPSIDE' | 'DOWNSIDE'} key
 * @param {'Base' | 'Upside' | 'Downside'} name
 */
function makeScenario(key, name) {
  const source = recruiterSnapshot.scenarios[key];
  return {
    name,
    revenue: source.REV_NET.value,
    grossProfit: source.GROSS_PROFIT.value,
    ebitdaProxy: source.EBITDA_PROXY.value,
    ebitdaMargin: source.EBITDA_PROXY_MARGIN.value,
    contribution: source.CONTRIBUTION.value,
    ccc: source.CCC.value,
  };
}

const base = makeScenario('BASE', 'Base');
const upside = makeScenario('UPSIDE', 'Upside');
const downside = makeScenario('DOWNSIDE', 'Downside');

// Shared by the live Executive adapter and the dependency-free cross-artifact QA.
export const page1Scenarios = {
  period: recruiterSnapshot.current_period,
  scenarios: [upside, base, downside],
  base,
  upside,
  downside,
};
