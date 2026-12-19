/* This is a browser-only teaching sensitivity, not the Python evidence matcher. */
(function (root) {
  'use strict';
  const BASE = Object.freeze({ buyer: 26100, seller: 26450, signedEV: 30600, peg: 2400, historicalEBITDA: 3650 });
  const PRESETS = Object.freeze({
    both: Object.freeze({ includeB: true, grniBInBase: true, receiptsSupported: true }),
    aOnly: Object.freeze({ includeB: false, grniBInBase: true, receiptsSupported: true }),
    missing: Object.freeze({ includeB: true, grniBInBase: true, receiptsSupported: false }),
  });
  function calculate(state) {
    if (!state || !['includeB', 'grniBInBase', 'receiptsSupported'].every(k => typeof state[k] === 'boolean') || !state.receiptsSupported) {
      return { status: 'OPEN', buyerPayable: null, trueUp: null, nwcDelta: null, rows: null };
    }
    const rows = [{ id: 'A', inventory: 100, incrementalGRNI: 100, nwc: 0 }];
    if (state.includeB) {
      const grni = state.grniBInBase ? 0 : 50;
      rows.push({ id: 'B', inventory: 50, incrementalGRNI: grni, nwc: 50 - grni });
    }
    const total = rows.reduce((sum, row) => sum + row.nwc, 0);
    return { status: 'RECONCILED_IN_TRAINING_ONLY', buyerPayable: BASE.buyer + total, trueUp: BASE.buyer + total - BASE.seller, nwcDelta: total, rows };
  }
  const api = Object.freeze({ BASE, PRESETS, calculate });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NOVABITE_MODEL = api;
}(typeof window === 'undefined' ? globalThis : window));
