/**
 * Page 4's existing eligibility screen. VND amounts are in millions; 0.5 is
 * the existing tolerance on contribution less modeled WC cost.
 * @typedef {{id: string, net: number, contribution: number, wc: number, after: number}} PriorityCustomer
 */
/** @param {PriorityCustomer} row */
export function priorityEligible(row) {
  return Number.isFinite(row.net) && row.net > 0 && Number.isFinite(row.after) &&
    Number.isFinite(row.contribution) && Number.isFinite(row.wc) &&
    Math.abs(row.contribution - row.wc - row.after) <= 0.5;
}

/**
 * Preserve the Top 8 value ranking. Exception status is an independent
 * diagnostic, not a change to Protect/Monitor policy or credit approval.
 * @template {PriorityCustomer} T
 * @param {T[]} rows
 */
export function buildCustomerPriority(rows) {
  const eligible = rows.filter(priorityEligible);
  const ranked = [...eligible].sort((a, b) => b.after - a.after).slice(0, 8);
  const watchlist = eligible.filter(row => row.id === 'C06' || row.after < 0)
    .sort((a, b) => Number(a.id !== 'C06') - Number(b.id !== 'C06') || a.after - b.after)
    .map(customer => ({ customer, reviewTerms: customer.id === 'C06', modeledLoss: customer.after < 0 }));
  return { ranked, watchlist, withheldIds: rows.filter(row => !priorityEligible(row)).map(row => row.id) };
}

/**
 * Concentration uses the full 24-account model, not the eligible-only Top 8 scope.
 * Negative contributions stay in the signed portfolio denominator (VNDm).
 * @template {PriorityCustomer} T
 * @param {T[]} rows
 */
export function buildAfterWcConcentration(rows) {
  if (rows.length !== 24 || new Set(rows.map(row => row.id)).size !== 24 ||
      !rows.every(priorityEligible)) return null;
  const portfolioAmount = rows.reduce((sum, row) => sum + row.after, 0);
  if (!Number.isFinite(portfolioAmount) || portfolioAmount <= 0) return null;
  const topFive = [...rows].sort((a, b) => b.after - a.after).slice(0, 5);
  const topAmount = topFive.reduce((sum, row) => sum + row.after, 0);
  return Number.isFinite(topAmount) ? { topFive, topAmount, portfolioAmount } : null;
}
