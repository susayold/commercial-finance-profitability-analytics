// CSV values are text. Require an explicit decimal number before Number()
// is used for arithmetic, so a missing field can never impersonate booked zero.
const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const FIELDS = ["forecast_revenue_vnd", "actual_revenue_vnd"];

function validRevenue(raw) {
  if (typeof raw !== "string" || !DECIMAL.test(raw)) return false;
  const value = Number(raw);
  // A nonzero mantissa may underflow to zero; do not certify that as an entered zero.
  const mantissa = raw.split(/[eE]/, 1)[0];
  return Number.isFinite(value) && value >= 0 && (value !== 0 || !/[1-9]/.test(mantissa));
}

export function gateARequiredRevenueIssues(rows) {
  return rows.flatMap((row, i) => FIELDS.filter(field => !validRevenue(row[field]))
    .map(field => `data row ${i + 1}: ${field} must be an explicit finite, non-negative VND amount`));
}
