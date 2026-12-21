/* The format families explicitly present in the two pinned NovaBite XLSX files. */
(function (root) {
  'use strict';
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const numeric = Object.freeze({
    '#,##0.000;(#,##0.000);"-";@': { digits: 3, grouping: true, dash: true },
    '0.000000;(0.000000);0.000000;@': { digits: 6, grouping: false },
    '#,##0;(#,##0);"-"': { digits: 0, grouping: true, dash: true },
    '#,##0.00;(#,##0.00);0.00': { digits: 2, grouping: true },
  });
  const dateCodes = new Set(['mmm-yy"A"', 'dd-mmm-yy', 'dd-mmm-yyyy']);
  function dateParts(value, date1904) {
    const days = Math.floor(value);
    if (!Number.isFinite(days) || days < 0 || days > 2957003) return null;
    // Excel's legacy 1900 date system includes the non-Gregorian serial 60.
    if (!date1904 && days === 60) return [1900, 1, 29];
    if (!date1904 && days === 0) return null;
    const epoch = date1904 ? Date.UTC(1904,0,1) : Date.UTC(1899,11,days < 60 ? 31 : 30);
    const d = new Date(epoch + days * 86400000);
    return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
  }
  function display(value, code = 'General', settings = {}) {
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    if (typeof value !== 'number' || !Number.isFinite(value)) return String(value);
    const locale = settings.locale || 'en-US';
    const num = (x, digits, grouping) => new Intl.NumberFormat(locale, {
      useGrouping: grouping, minimumFractionDigits: digits, maximumFractionDigits: digits
    }).format(x);
    if (Object.hasOwn(numeric, code)) {
      const spec = numeric[code];
      if (value === 0 && spec.dash) return '-';
      const out = num(Math.abs(value), spec.digits, spec.grouping);
      return value < 0 ? '(' + out + ')' : out;
    }
    if (dateCodes.has(code)) {
      const d = dateParts(value, settings.date1904 === true);
      if (d) {
        const [year, month, day] = d;
        const yy = String(year).slice(-2);
        if (code === 'mmm-yy"A"') return MON[month] + '-' + yy + 'A';
        return String(day).padStart(2, '0') + '-' + MON[month] + '-' + (code === 'dd-mmm-yyyy' ? year : yy);
      }
    }
    if (code === '0.0%') return new Intl.NumberFormat(locale, {
      style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1
    }).format(value);
    if (code === '0.0"x"') return num(value, 1, false) + 'x';
    return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 12 }).format(value);
  }
  function raw(value) {
    if (value === null || value === undefined || value === '') return '';
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    return String(value);
  }
  const api = Object.freeze({ display, raw });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NOVABITE_DISPLAY = api;
}(typeof window === 'undefined' ? globalThis : window));
