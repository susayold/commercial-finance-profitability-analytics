# Promotion ROI, pricing and fixed-budget allocation methodology

## Why this module exists

The commercial-finance plan requires a finance decision, not a gross-sales leaderboard. Every proposed promotion must show incremental contribution **after** variable cost and campaign spend; every allocation recommendation must conserve the approved budget.

## Promotion ROI

For each event:

```text
Incremental units = baseline units × modeled uplift
Incremental revenue = incremental units × net price
Incremental CM after spend = incremental revenue − incremental variable cost − promotion spend
ROI on spend = incremental CM after spend ÷ promotion spend
```

The hurdle is 25% in the synthetic case. Events at or above the hurdle are `APPROVE_WITH_GUARDRAIL`; the rest are `REJECT`. The uplift, variable-cost ratio and spend are assumptions, so the result is simulated and not causal evidence. Four of the eight modeled events have negative after-spend contribution; E07 is the additional reject with positive contribution.

### Worked control: E07 Beverage reset

Use the [promotion decision CSV](../data/promotion_roi_synthetic.csv#L8) for this simulated campaign. Modeled incremental revenue is VND 684.00m (9,000 units × VND 76,000 net price). Estimated variable cost is VND 622.44m (91% of that revenue), leaving VND 61.56m **before** campaign spend. Subtract the VND 50.00m assumed spend once: VND 11.56m after spend ÷ VND 50.00m = **23.12% ROI**. At the 25% hurdle, the required after-spend contribution is VND 12.50m; E07 falls short by VND 0.94m. Decision: **REJECT** (the [final finance fact](../data/finance_model/final_v1/fact_promotion.csv#L8) calls this **Stop**).

The [historical base-only builder](../scripts/build_fpa_model_v2.mjs#L60) shows “Approve with guardrail” in `Promotion_Pricing!J10` whenever pre-spend contribution in `I10` is positive. That is not an ROI approval. The [enhanced legacy builder](../scripts/build_fpa_model_v2_finance_enhanced.mjs#L43-L51) replaces it with the after-spend test in `J10:M10`. This campaign is not the separately numbered [operating-ledger E07 stockout](HIDDEN_TRUTH_GENERATOR_SPEC.md#L38). Before using it for a real decision, Commercial Finance must verify incremental units against a counterfactual, net price after discounts, incremental variable costs and approved campaign spend on the same scope.

## Pricing simulator

The dedicated `Pricing_Simulator` tab and `data/pricing_simulator_synthetic.csv` show the full price-response chain:

```text
New price = baseline price × (1 + price change)
Volume response = elasticity × price change
New units = baseline units × (1 + volume response)
Scenario CM = new units × (new price − unit cost)
CM delta = scenario CM − baseline CM
```

For a constant unit-cost case, the non-zero break-even price change is calculated as:

```text
break-even ΔP = −(((baseline margin × elasticity) + baseline price)
                  ÷ (baseline price × elasticity))
```

The elasticity and unit-cost response are assumptions, not causal estimates. A real implementation should estimate elasticity from a valid experiment or historical counterfactual and add competitor-price, discount and capacity constraints before approval.

## Fixed-budget reallocation

For each channel:

```text
Recommended budget = min(total approved budget × target share,
                         channel capacity,
                         current budget × (1 + max increase %))
Budget delta = recommended budget − current budget
Incremental contribution = budget delta × marginal ROI
```

The target shares are chosen so the recommended budgets sum exactly to the current approved total (VND 4.35bn). This is a reallocation, not an invented funding request. Capacity and maximum-increase caps are checked explicitly. Negative deltas are not automatically “bad”: they fund higher marginal-ROI channels while protecting a minimum presence in Wholesale.

## QA and evidence boundary

- `data/promotion_roi_synthetic.csv` and `scripts/validate_promotion_roi.mjs` recalculate units, revenue, contribution, ROI and hurdle decisions.
- `data/budget_reallocation_synthetic.csv` and `scripts/validate_budget_reallocation.mjs` recalculate conservation, caps, deltas and incremental contribution.
- All rows are `SIMULATED_DERIVED`; replace them with approved campaign/finance data before presenting observed ROI.

