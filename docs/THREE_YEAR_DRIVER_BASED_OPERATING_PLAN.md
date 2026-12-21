# Three-Year Driver-Based Operating Plan

## Purpose

This module extends the monthly FP&A case into a strategic operating plan without using terminal-value logic. The published output is annual for FY2026–FY2028 under Base, Upside and Downside. Its opening reference is the governed FY2025 Base KPI snapshot, not the monthly statement model. It is a deterministic planning rehearsal based on the current synthetic VietNova operating and statement layers, not approved company guidance.

## Driver architecture

Each scenario compounds revenue and OPEX from the same FY2025 Base and adds its annual gross-margin change. EBITDA proxy is gross profit less OPEX. DSO, DIO and DPO determine the cash conversion cycle, not EBITDA proxy. This published module does not model a separate volume/price/mix, headcount, CAPEX or cash-flow bridge.

| Scenario | Revenue growth | Gross-margin delta | OPEX growth | DSO / DIO / DPO | Decision use |
|---|---:|---:|---:|---:|---|
| Base | 6.0% | +0.5pp/year | 5.0% | 38 / 45 / 35 | Fund balanced growth |
| Upside | 10.0% | +1.2pp/year | 4.5% | 32 / 38 / 40 | Scale only where CM clears hurdle |
| Downside | -2.0% | -1.0pp/year | 7.0% | 52 / 60 / 28 | Protect cash and defer discretionary spend |

## Strategic initiatives and gates

The initiative register is in `data/planning/operating_plan_initiatives.csv`. Each initiative has an owner, investment, benefit metric, risk, stage gate and kill criterion. This prevents a long-range plan from becoming a list of unowned aspirations.

## Reconciliation and controls

- `data/planning/three_year_operating_plan.csv` contains nine annual rows (one per year and scenario). Each row withholds closing cash and debt.
- `data/planning/operating_plan_reconciliation.csv` records eight FY2026 checks per scenario against the governed plan inputs; it does not reconcile the prior monthly liquidity model to this annual plan.
- `scripts/validate_three_year_operating_plan.mjs` checks the governed baseline, reconciliation status, annual scenario coverage and row-level liquidity withholding. It does not approve a cash roll-forward.
- No DCF terminal growth or equity-value assumption is used in this operating plan.

## Evidence boundary

All rows are `SIMULATED/DERIVED`. The VND 8bn guardrail is a planning policy, not modeled cash or a measured funding shortfall. Reconcile opening cash and debt to the governed planning baseline before releasing a cash path. Approve the baseline and scenario assumptions before using this for live management decisions.
