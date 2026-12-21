# Forecast Versioning & Backtest v2

## Purpose

The module demonstrates how FP&A records Budget, RF1, RF2, RF3, Latest Estimate and Actual separately with freeze, cutoff and actual-availability dates. It covers revenue, gross profit, EBITDA proxy, CFO and working capital at 1-, 2-, 3- and 6-month horizons.

## Artifacts

- `data/forecast/forecast_versioned_snapshots_v2.csv`: frozen snapshot grain with freeze/cutoff/availability timestamps.
- `data/forecast/forecast_backtest_metrics_v2.csv`: Bias, WAPE, MAE and forecast-value-add versus Budget by version, metric and horizon.
- `data/forecast/forecast_version_bridge_v2.csv`: fixed illustrative allocations to volume, price, mix, cost, OPEX and working capital for each version transition, not measured driver effects.
- `data/forecast/forecast_override_log_v2.csv`: owner, reason, date, affected metrics and approval status for each override.
- `scripts/validate_forecast_versioning_backtest_v2.mjs`: timestamp ordering, arithmetic, metric coverage and bridge checks.

## Governance boundary

The `SIMULATED_BACKTEST` fixture constructs forecast values by applying preset offsets to each target month's simulated actual. The recorded dates illustrate the timing controls; they do not establish that the values were forecast before close. Lower errors in later vintages are built into the offsets, not evidence of improved forecasting. Live Bias/WAPE remains blocked until an approved internal pre-close snapshot and post-close actuals are supplied.
