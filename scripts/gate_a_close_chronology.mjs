// Gate A intake schema uses a date-only close and explicit-offset timestamps.
// Use the actual-availability offset as the declared reporting calendar.
function validCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const utc = new Date(value + "T00:00:00Z");
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === value;
}

function timestamp(value) {
  const match = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || !validCalendarDate(match[1]) || match[2] === "-00:00") return null;
  const instant = Date.parse(value);
  return Number.isFinite(instant) ? { instant, offset: match[2] } : null;
}

function issue(row) {
  const created = timestamp(row.forecast_created_at);
  const cutoff = timestamp(row.forecast_cutoff_at);
  const available = timestamp(row.actual_available_at);
  if (!validCalendarDate(row.actual_period_close_date) || !created || !cutoff || !available) {
    return "require a valid close date and creation, cutoff and actual-availability timestamps with an explicit known UTC offset";
  }
  const start = Date.parse(row.actual_period_close_date + "T00:00:00" + available.offset);
  const nextDay = start + 86_400_000;
  if (created.instant > cutoff.instant || cutoff.instant >= nextDay || cutoff.instant >= available.instant) {
    return "require creation at or before cutoff, and cutoff before close-day end and actual availability";
  }
  // A date-only close cannot establish intraday ordering. Hold same-day evidence too.
  if (available.instant < nextDay) return "actual availability must be on a calendar date after the declared close date";
  return null;
}

export function gateACloseChronologyIssues(rows) {
  return rows.flatMap((row, i) => {
    const reason = issue(row);
    return reason ? [`data row ${i + 1}: ${reason}`] : [];
  });
}
