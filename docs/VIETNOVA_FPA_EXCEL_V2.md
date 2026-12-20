# VietNova editable FP&A workbook v2

[Download the Excel workbook](../site/public/downloads/VietNova_FPA_Excel_v2.xlsx).

This standalone **Jan–Dec FY2027 simulation** uses VND millions. It is not a company filing or a restatement of the controlled FY2025 case. The previous recruiter workbook and the controlled release remain unchanged. The live forecast-accuracy gate remains open.

## Try it

1. Open **CFO View**. The saved Base case has January–March simulated actuals; April–December are forecast.
2. Update the editable inputs in **Sales Input** and **Finance Input**. Set the closed-month count in **Control** only when the month's inputs are complete. April simulated actuals are preloaded for testing. For April Base days payable outstanding (DPO), edit `Finance Input!G25` (26 days in the saved workbook), not `Finance Input!G24`, which selects DPO for the active scenario.
3. Switch **Base / Upside / Downside** in **Control**. Budget is the comparison; Outlook combines closed actuals and the latest forecast for open months.
4. Follow the results through **Commercial** (revenue, contribution, price/volume/mix), **Finance** (linked P&L, balance sheet, cash flow and funding), and **Checks**. Save a dated copy if you want to retain a forecast snapshot.

**Customer returns at close.** In **Sales Input**, discounts and returns reduce the month’s net sales before the credit-sales share splits that amount between implied cash sales and new credit sales. `Finance Input` row 58 records collections on credit sales. Do not use it for a standalone refund or to apply a credit note to an earlier invoice. The workbook does not track those events separately, so reconcile them outside it before relying on cash or receivables.

## Acceptance checks

| Test | Expected result |
|---|---|
| Saved Base; three closed months | Balance sheet ties across all twelve months. Minimum cash is VND 12.0m in June. |
| Change the scenario, keep three months closed | January–March actuals do not change. Downside first falls short of the funding requirement in May by at least VND 55.83m. The workbook does not present the unfinanced future path as a valid cash forecast. |
| Move the Actual cutoff from 3 to 4 | April net sales change from VND 86.604711m (forecast) to VND 93.990088m (Actual). January–March stay unchanged. |
| Delete the selected April DSO assumption in a copy | Cash is not reported from April; zero is treated separately as a valid assumption. |
| January variance tie-out | Net-sales and contribution bridges reconcile within VND 0.000001m. |

**Cash check: balance vs. movement.** `Checks` row 16, labeled `Thuần tiền sau tài trợ`, reads **reported month-end cash** from `Finance` row 45. It does not read the month’s **net cash movement**, which is `Finance` row 28. In saved Base June, `Checks!I16` and `Finance!I45` show VND **12.00m** at month-end, while `Finance!I28` shows a **VND 4.34m decrease** from the VND 16.34m opening balance. Use `Checks` row 17 for the reconciliation status.

Verify the published package, saved Base calculations and chart references with Python 3 (no extra dependencies):

```sh
python3 scripts/verify_vietnova_excel_v2.py site/public/downloads/VietNova_FPA_Excel_v2.xlsx
```

### Optional workbook recalculation

From the repository root, use Node in an environment where `@oai/artifact-tool` is already provisioned and resolvable. A plain checkout does not provide this runtime.

```sh
node scripts/recalc_vietnova_cutover.mjs
node scripts/recalc_vietnova_partial_actual_rollback.mjs
```

The first test closes April, checks that the four actual months stay fixed across scenarios, and confirms that an unfunded Downside withholds reported May–December cash, total assets and the balance-sheet tie. Liabilities and equity totals may still show provisional values (for example, `Finance!H58` and `Finance!H60` for May). Do not treat those values as a released balance sheet. The second test rolls back an incomplete April close without filling its missing receipt, then completes that close. Both calculate in memory and leave the source workbook unchanged.

**Forecast tax scope.** In a disposable Base copy with three or four simulated months closed, clear `Finance Input!C94` or enter an invalid rate. Closed simulated actuals and their reconciliation stay unchanged; valid net sales, contribution and management EBITDA remain available. The CFO View flags **Finance Input**, open-month current tax, profit after tax and operating cash flow are withheld, and the open months do not pass `Checks`. Any provisional cash roll-forward is not a released forecast; the full-year minimum cash (`CFO View!B16`) is `n.a.`. Restore the approved numeric rate (an intentional **0%** is valid), recalculate and recheck the open months before using forecast cash. Run `node scripts/recalc_vietnova_forecast_tax_scope.mjs` with the optional runtime above to verify in memory without rewriting the workbook; this does not verify native Windows Excel.

The GitHub FY2027 parity check compares saved workbook data with the browser snapshot. It does not run these optional recalculation tests.

The file has eight worksheet tabs and two native chart objects. The published package and its saved calculations were checked; scenario and cutoff tests were run in a spreadsheet calculation engine. Windows Excel open, recalculation, chart rendering and printing are **not verified**. No automatic ERP import, permanent forecast-vintage history, or 13-week treasury model is included.

## Commercial review: test each driver, not just the total

The verifier independently recomputes 312 values and tie-outs across all 12 months from saved Sales Input and Control assumptions. It tests budget and outlook revenue/cost totals plus volume, mix, price, new/lost combinations, deductions and contribution drivers. It would reject a build that shifted VND 1m between volume and mix despite leaving the bridge total unchanged. The checks read saved workbook values; they do not recalculate the file in Excel. Individual outputs allow up to VND 2 for source-engine rounding; residuals must remain within VND 1.

### Cash stress: higher sales can leave less cash

In a disposable copy, keep Base and three closed months. Change the April price multiplier on Control (G16: 1.00→1.05), Base DSO on Finance Input (G17: 28→38), or both. Values in VND m, displayed to two decimals.

| April forecast | Net sales | EBITDA | Cash before financing |
|---|---:|---:|---:|
| Saved Base | 86.60 | 7.96 | 47.71 |
| Higher price only | 90.93 | 11.84 | 48.50 |
| Slower collections only | 86.60 | 7.96 | 31.17 |
| Higher price and slower collections | 90.93 | 11.84 | 31.14 |

Compared with Base, the combined case adds VND 4.33m in sales but leaves VND 16.57m less April cash. The VND 19.68m increase in closing trade receivables is the main drag; incremental channel cost and cash tax explain the remainder of the bridge. Check Finance G10/G15/G41/G45 and G53, then verify Checks G17. None of the four scenarios draws in April. The spreadsheet-engine recalculation passed all four cases, left January–March and the April budget unchanged, and reproduced Base after resetting the inputs. This is simulated April forecast, not an actual or a claim about forecast accuracy; native Windows Excel was not tested. Later forecast months may change as April receivables roll forward.

### April stress: unchanged earnings, different cash

In a disposable workbook copy, keep `Control!C5` at `Base` and `Control!C6` at `3` (January–March closed). Change only `Finance Input!G17` (April DSO, days to collect) and `Finance Input!G25` (April DPO, days to pay). The revolver limit stays VND 22.00m and the cash floor stays VND 12.00m. Reset the inputs to 28/26 afterward.

| April DSO / DPO (days) | Closing AR | Closing trade AP | Operating cash flow | Cash before draw | Revolver draw | Reported cash | Floor gap |
|---|---:|---:|---:|---:|---:|---:|---:|
| 28 / 26 (saved Base) | 46.30 | 75.53 | 21.55 | 47.71 | 0.00 | 47.71 | 0.00 |
| 42 / 14 | 69.46 | 40.67 | -36.47 | -10.31 | 22.00 | 11.69 | 0.31 |
| 42 / 34 | 69.46 | 98.78 | 21.64 | 47.80 | 0.00 | 47.80 | 0.00 |

Amounts are in VND m. Table values are rounded; the working-capital and CFO bridge uses unrounded amounts. April EBITDA stays **7.96** and profit after tax stays **4.54** in all three cases. At 42/14, trade receivables plus inventory less trade payables rise **58.01** versus Base, reducing operating cash flow by the same amount. Trace `Finance!G53/G72`, `G23:G24` and `G41/G43/G45/G47`. All 12 months reconciled in the spreadsheet-engine replay, but the 42/14 case still has a cash gap. The 42/34 offset is a sensitivity, not a recommendation to defer payments. Confirm funding availability and supplier terms separately.

### Funding stress: distinguish available cash from the cash floor

**Decision:** In the combined stress, June needs VND 12.84m of drawable financing to reach its VND 12.00m cash floor. A VND 10m line keeps raw cash positive but leaves a VND 2.84m shortfall. A zero line leaves negative raw cash, so the workbook withholds reported June cash and the subsequent unfinanced path. A balanced statement alone is not a funding decision.

In a disposable copy, keep Base and three closed months. Set **Finance Input G17** (April DSO) from 28 to 42, then **H21** (May DIO) from 25 to 30; leave June DSO/DIO unchanged. Vary **I49** (June Base facility limit). Never overwrite the selected-limit formula in I48.

| June facility (VND m) | Draw (I43) | Reported cash (I45) | Shortfall to floor (I47) | Decision (I48) |
|---:|---:|---:|---:|---|
| 22.00 | 12.84 | 12.00 | 0.00 | Floor met after draw |
| 10.00 | 10.00 | 9.16 | 2.84 | Source an additional buffer |
| 0.00 | 0.00 | Withheld | At least 12.84 | No funded forecast |

- **April:** Slower collections shift VND 23.15m into closing receivables and reduce cash by the same amount. The DSO-only stress reverses by May and does not explain the June deficit.
- **May–June:** May inventory rises VND 9.80m. May payables rise VND 8.22m, so the immediate net cash impact is VND 1.58m. Paying suppliers in June reverses the benefit of May's higher payables: June vendor cash payments rise VND 6.91m, so June CFO drops from VND 6.82m to −0.09m. June cash before a new draw is −0.84m (Finance I41); raw cash is available for diagnosis in I44 even when reported cash is withheld.
- **Controls:** Spreadsheet-engine runs verified the direct/indirect CFO tie and the linked cash/BS controls on the funded path; revenue, EBITDA, Budget and January–March remained unchanged. The source workbook was not edited. With Node and the optional `@oai/artifact-tool` runtime available, reproduce the test with `node scripts/recalc_vietnova_facility_stress.mjs`; the earlier Python verifier remains dependency-free and checks saved values only. Native Windows Excel was not tested. [IAS 7](https://www.ifrs.org/issued-standards/list-of-standards/ias-7-statement-of-cash-flows.html/) explains the direct and indirect CFO methods; it is not a claim that this synthetic model complies with IFRS.

### Opening revolving debt above its limit is separate from the cash floor

**CFO View** reports the first supported forecast month in which opening revolving debt exceeds the selected facility limit by **more than VND 1** (0.000001 VND m). The dated excess is separate from the minimum-cash shortfall; do not add the two amounts. The control does not assume a repayment, book a cash movement, relax the financing gate, or imply that the agreement requires an immediate paydown.

**Before-draw capacity is not month-end headroom.** In a reconciled forecast month, `Finance` row 42 is the model’s capacity before that month's draw. The modeled line left at month-end is `MAX(0, selected limit − closing revolver debt)` (`Finance Input` row 48 and `Finance` row 71). If closing revolver debt exceeds the limit, show the difference separately as modeled closing excess, not negative headroom. In a disposable saved Base copy, raise only December's cash floor (`Finance Input!O53`) from VND 12m to VND 45m. December shows VND 17.65m before drawing VND 12.42m (`Finance!O42/O43`), but only **VND 5.23m** of the modeled line remains at month-end (`Finance Input!O48` less `Finance!O71`). Reported cash is exactly at the floor (`Finance!O45/O46`).

For a net-debt estimate, subtract reported month-end cash (`Finance` row 45) from closing term and revolving debt (rows 70 and 71). A real numeric zero is valid. If closing cash is withheld, report neither net debt nor confirmed closing headroom; do not substitute zero or use provisional debt totals. The cash floor is a planning threshold, not a restricted-cash classification. Check actual cash restrictions and facility terms separately before relying on any draw or repayment.

In a disposable copy, keep Base and three declared closed months. Set **Finance Input G17** to 42 and **H21** to 30, as in the funding stress above. Edit the case inputs **I49/J49**, not the selected-limit formulas **I48/J48**.

| June / July Base limits (VND m) | Minimum-cash signal | Opening-debt signal |
|---|---|---|
| 22 / 10 | No confirmed cash-floor gap; July onward is withheld | July: VND 2.84m opening debt above limit |
| 10 / 5 | June: at least VND 2.8m below the floor while later periods are withheld | July: VND 5.0m opening debt above limit |

A missing, negative or invalid selected cap is **unknown**; numeric zero is a valid cap. Closed actual months are outside this forecast-only check. If January is forecast, the reported opening debt must come from a complete, balanced opening state. For later months the preceding cash/BS close must support the carried opening liability; provisional debt after an unfunded month cannot establish a breach. A confirmed breach exactly at VND 1 does not flag; a known excess greater than VND 1 but below VND 0.1m is displayed as **<0.1m**.

Use Node and the optional `@oai/artifact-tool` runtime: `node scripts/recalc_vietnova_overlimit.mjs`. The existing `recalc_vietnova_facility_stepdown.mjs` also checks that the **Finance** schedule withholds the unresolved path and does not add an automatic repayment. Native Windows Excel was not tested.

### CFO View: show data readiness without hiding a known funding gap

**Use a whole-number cutoff.** Enter a numeric whole number from 0 through 12 in `Control!C6`. A fractional entry can leave `Chốt đến`, latest-month Actual and FY Outlook populated even when `CFO View!C7` says the cutoff is invalid. Do not use those outputs in that state. Correct the cutoff, recalculate and verify the intended closed periods in `Checks`. A valid 0 means no months are closed.

**Missing forecast asset life can also withhold booked cash.** In a disposable Base copy with `Control!C6 = 3`, clearing `Finance Input!C93` (new-asset useful life; 30 months in saved Base) leaves January–March booked depreciation (`Finance!D18:F18`) unchanged. The current cash release gate (`Finance!D84:O84`) withholds reported month-end cash (row 45), and no month passes `Checks` row 17, even if `CFO View!C7` remains `OK`. Do not substitute provisional cash (row 44) or enter an arbitrary life. Verify and restore the approved useful life, recalculate, and recheck row 17 before relying on cash. The [optional C93 diagnostic](../scripts/recalc_vietnova_forecast_asset_life_scope.mjs) reproduces the current limitation and tests a forecast-only counterfactual in memory; it does not change the workbook.

**Missing commercial Budget can withhold cash.** If `CFO View!C7` flags Sales Input, check both Current and Budget input checks on **Commercial**. A missing approved commercial Budget input can withhold reported cash from that month onward even when Current earnings still display. Restore the approved input rather than entering a substitute zero or editing booked collections. Until the checks pass, do not substitute provisional cash (`Finance` row 44) for reported month-end cash (row 45).

The CFO view labels the cutoff as the **requested** close count, checks whether the selected period inputs are usable, and does not describe a missing-input month as cleared. If June already has a confirmed cash shortfall and July inputs are missing, the primary action still calls for funding while the readiness banner identifies the input issue separately. In a partially verified path, the stated minimum shortfall rounds down: a verified VND 12.855376m lower bound is displayed as **≥12.8m**, not ≥12.9m. Complete paths retain the numeric amount.

The readiness/lower-bound change affects four cells on CFO View only; the separate revolver monitor adds summary and helper cells on the same tab. It does not change the cash forecast, calculation guards, accounting formulas, loan assumptions or charts. With the same optional Node runtime, run `node scripts/recalc_vietnova_cfo_readiness.mjs` to exercise the three cases (partial lower bound, known gap plus later missing sales, and a requested April close without receipts).

### CFO action and reporting tolerance

A confirmed cash-floor gap remains the first action, even if another month lacks inputs. If there is no confirmed cash-floor gap, input readiness is OK and opening revolving debt is already above its limit, CFO View asks to **confirm the effective facility limit and the appropriate response**. If inputs are flagged instead, the existing input-repair action remains and the independently verified over-limit amount remains visible alongside it. These are decision prompts, not instructions to repay or draw funds.

CFO View aligns its cash-floor flags to the Finance reporting tolerance: a released nonnegative cash balance that is short by **VND 1 or less** does not trigger a funding action or become the first shortfall date. A **positive confirmed gap with cash withheld** still flags the unfunded period, including when raw cash is negative under a zero floor. A missing period does not flag, and real zero cash does not count as missing. The raw cash, facility terms, financing decisions and accounting calculations remain unchanged.

In the combined DSO/DIO stress above, a June limit only VND 0.1 below the draw needed for the floor does not suppress the independently verified July over-limit action. If July instead has a real VND 10.32m cash gap, the first eligible gap is July, not the June rounding difference.

With the optional spreadsheet runtime, run `node scripts/recalc_vietnova_cap_action.mjs` and `node scripts/recalc_vietnova_cfo_floor_tolerance.mjs`. The checks recalculate the workbook in memory; native Windows Excel is not verified.

### CFO readiness: check the selected monthly facility limit

The CFO banner rejects scenario labels other than **Base, Upside or Downside**, even if a wildcard such as `Bas*` matches a legacy lookup. A valid numeric zero is an intentional facility limit, not missing data. A blank or negative **selected forecast** cap is not evidence of a zero limit or of an excess: CFO View reports the facility input issue and the action points to **Finance Input**. Inactive scenarios and closed actual periods are outside this check. Enter caps as numbers, not pasted numeric-looking text; pasted text coercion is not covered by this report-only update.

Confirmed cash action still comes first. When the only readiness issue is another cap input, a previously supported over-limit amount and its action remain visible separately from that warning. Existing Sales/Control readiness remains unchanged. The update changes only **CFO View C7 and B17**: no change to the facility formulas, financing assumptions, approved cases, cash math, charts, or the underlying Control validator. A prior month with unverified debt does not, by itself, make a typed cap invalid.

Reproduce 18 readiness cases with the optional spreadsheet runtime: `node scripts/recalc_vietnova_cap_input_readiness.mjs`. Tests include Base/Upside/Downside, exact and wildcard scenario labels, blank/negative/zero caps, inactive and closed months, and a verified funding or excess signal in a different month. The script recalculates in memory without modifying the workbook.

## Design references

Methodology only; no sample workbook, third-party data or assets are bundled: [ICAEW Twenty Principles](https://www.icaew.com/technical/technology/excel-community/20-principles-for-good-spreadsheet-practice-2024-edition), [FAST](https://fast-standard.org/the-fast-standard/), [IBCS notation](https://www.ibcs.com/ibcs-version-2-0/), [F1F9 corporate model examples](https://www.f1f9.com/example-models/) and [Korven budget-versus-actual example](https://korvenconsulting.com/budget-vs-actual-report). The [Wall Street Prep cash-flow example](https://www.wallstreetprep.com/knowledge/demystifying-the-13-week-cash-flow-model-in-excel/) informed discussion of liquidity controls, not the scope or calculations of a weekly model.

The [SAP gross revenue variance method](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/5e23dc8fe9be4fd496f8ab556667ea05/57d3f69bc76247dab7131313c50bf485.html) informs the matched price/volume/mix ladder. New/lost SKU-channel pairs and the net revenue and contribution bridges are VietNova extensions.
