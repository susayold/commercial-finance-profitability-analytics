# FP&A reviewer supplement: keep the evidence bases separate

This is a read-only note for the fictional VietNova and NovaBite cases. It does not change the controlled release, approve either draft, or authorize an operational decision. The reviewed public baseline is [`ebb76ac`](https://github.com/susayold/commercial-finance-profitability-analytics/tree/ebb76ace2a320fe375f9f321972cb7465f475903). For no-sign-in artifacts, start with the [public workbook guide](fpa-public-workbook-guide.md).

## VietNova FY2025: OPEX units and the two scenario bases

**Suggested Operations label:** **139.6 million VND per average planning head for FY2025**. Divide full-precision simulated annual Operations OPEX (about 4.1254294 billion VND) by average monthly planning headcount (about 29.54167), then convert to millions. The [planning definition](https://github.com/susayold/commercial-finance-profitability-analytics/blob/ebb76ace2a320fe375f9f321972cb7465f475903/docs/OPEX_HEADCOUNT_PLANNING_MODULE.md#L19-L30) uses opening and closing headcount, not observed full-time equivalents or hours. Applying the unit conversion to the [rounded UI inputs](https://github.com/susayold/commercial-finance-profitability-analytics/blob/ebb76ace2a320fe375f9f321972cb7465f475903/site/app/resources-page6.tsx#L9-L15) instead gives about 139.7 million. That is not the source-precision result.

The simulated cost-center, management P&L and trial-balance amounts reconcile monthly, totaling **14,515.513524 million VND** for FY2025. The [BASE scenario row](https://github.com/susayold/commercial-finance-profitability-analytics/blob/ebb76ace2a320fe375f9f321972cb7465f475903/data/scenarios/scenario_summary.csv#L1-L2) supports two distinct comparisons:

| BASE comparison | BASE OPEX, million VND | FY2025 actual less BASE, million VND |
| --- | ---: | ---: |
| Implied by gross profit less EBITDA proxy | 14,019.4 | +496.1 |
| Explicit scenario OPEX column | 14,019.3 | +496.2 |

Page 6's **+496.1 million OPEN** item uses the scenario-implied comparison. It is an open explanation of the difference against plan, not an unreconciled GL balance. The explicit scenario comparison gives +496.2 million; do not silently substitute it for the published comparison or describe either result as a resolved variance.

## VietNova FY2027 draft and live forecast Gate A

[Owner draft #1](https://github.com/susayold/commercial-finance-profitability-analytics/pull/1), reviewed at `80854de`, is a **separate synthetic FY2027 plan**, not an update to controlled FY2025 actuals. The independent review matched **987 saved-output checks**: 756 Finance values, 120 commercial handoffs or budget inputs, 72 Checks values and 39 CFO View displays. These are overlapping calculation checks, not independent evidence sources. It does not establish native Windows Excel recalculation, live outcomes or approval to deploy.

**Gate A remains OPEN.** The controlled [forecast evidence policy](https://github.com/susayold/commercial-finance-profitability-analytics/blob/3b00397fa4934dc178a35248916bc982eb8f7379/reports/RECRUITER_CAPABILITY_FREEZE_V1.2.0_2026-09-10.md#L65-L80) requires a genuine approved forecast frozen before close and verified post-close actuals. A synthetic baseline with actuals available after close passed the fixture (11/11). An actual dated exactly at the cutoff failed the timing check (10/11). In a separate synthetic counterexample, an actual available after the cutoff but **before** the declared close still passed the fixture (11/11): the [validator](https://github.com/susayold/commercial-finance-profitability-analytics/blob/ebb76ace2a320fe375f9f321972cb7465f475903/scripts/validate_gate_a_intake_contract.mjs#L38-L50) compares availability to cutoff, not to close. The fixture still yields no live-eligible rows. This is a timing check to tighten after an approved close timestamp or local-date rule is defined, not evidence of real leakage.

## NovaBite: archival snapshot vs unmerged draft

NovaBite is a **separate fictional acquisition case**, not a workbook in the VietNova FY2025 or FY2027 model. The [historical public snapshot's source](https://github.com/susayold/commercial-finance-profitability-analytics/blob/ebb76ace2a320fe375f9f321972cb7465f475903/docs/deals-work-sample/novabite-fdd.html) embeds an older tracker that shows inventory-support request RQ-05 as `CLOSED` in E12. [Owner draft #2](https://github.com/susayold/commercial-finance-profitability-analytics/pull/2), reviewed at `8d1f0f1`, instead shows `OPEN` for the same request. The draft still requires reconciliation of aging, cycle counts and post-measurement sales support before requesting price or settlement approval. The archive is not proof of the current draft's status, and neither artifact constitutes approval or authorizes payment.
