/** Reconcile the three published FY2025 scenario margins, not other model periods. */
const names = ['Base', 'Upside', 'Downside'];
const fields = [
  ['revenue', 'REV_NET', 'VND bn'],
  ['ebitda', 'EBITDA_PROXY', 'VND bn'],
  ['margin', 'EBITDA_PROXY_MARGIN', '%'],
];
const halfUnit = 0.00005; // Each governed amount/rate is independently rounded to four decimals.
const reject = message => { throw new Error(`Page 8 FY2025 EBITDA proxy margin: ${message}`); };

export function readPage8ScenarioMargins(snapshot) {
  const scenarios = snapshot?.scenarios;
  if (snapshot?.current_period !== 'FY2025' || !scenarios || Object.keys(scenarios).length !== names.length
      || names.some(name => !Object.hasOwn(scenarios, name.toUpperCase()))) {
    reject('expected FY2025 Base, Upside and Downside owner rows');
  }
  return Object.fromEntries(names.map(name => {
    const source = scenarios[name.toUpperCase()];
    const metrics = Object.fromEntries(fields.map(([key, metric, unit]) => {
      const input = source?.[metric];
      if (input?.unit !== unit || !Number.isFinite(input.value)) reject(`${name}/${metric} must be a finite number in ${unit}`);
      return [key, input.value];
    }));
    const { revenue, ebitda, margin } = metrics;
    const revenues = [revenue - halfUnit, revenue + halfUnit];
    if (revenues[0] <= 0) reject(`${name}/REV_NET must have a positive rounded denominator`);
    // For signed EBITDA, test all ratio interval endpoints, then allow rounding of the margin itself.
    const ratios = revenues.flatMap(r => [ebitda - halfUnit, ebitda + halfUnit].map(e => 100 * (e / r)));
    const min = Math.min(...ratios) - halfUnit;
    const max = Math.max(...ratios) + halfUnit;
    const epsilon = 4 * Number.EPSILON * Math.max(1, Math.abs(min), Math.abs(max));
    if (!Number.isFinite(min) || !Number.isFinite(max) || margin < min - epsilon || margin > max + epsilon) {
      reject(`${name}: ${margin}% does not match EBITDA proxy ${ebitda}bn / revenue ${revenue}bn at source rounding precision`);
    }
    return [name, metrics];
  }));
}

export function checkPage8ScenarioMarginPayload(page, owner) {
  const rows = page.scenarioRange;
  if (!Array.isArray(rows) || rows.length !== names.length) reject('expected exactly three published scenario rows');
  function match(row, expected, label) {
    for (const [field] of fields) {
      if (!Number.isFinite(row?.[field]) || row[field] !== expected[field]) reject(`${label}/${field} does not match the FY2025 owner source`);
    }
  }
  for (const name of names) {
    const matches = rows.filter(row => row?.name === name);
    if (matches.length !== 1) reject(`expected exactly one published ${name} scenario row`);
    match(matches[0], owner[name], name);
  }
  const current = page.currentLanding;
  if (current?.period !== 'FY2025' || current.scenario !== 'BASE' || current.name !== 'Base') reject('current landing must be FY2025 Base');
  match(current, owner.Base, 'current Base landing');
}
