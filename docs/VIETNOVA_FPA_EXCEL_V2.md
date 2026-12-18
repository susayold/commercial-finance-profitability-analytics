# VietNova editable FP&A workbook v2

[Download the Excel workbook](../site/public/downloads/VietNova_FPA_Excel_v2.xlsx).

This standalone **Jan–Dec FY2027 simulation** uses VND millions. It is not a company filing or a restatement of the controlled FY2025 case. The previous recruiter workbook and the controlled release remain unchanged. The live forecast-accuracy gate remains open.

## Try it

1. Open **CFO View**. The saved Base case has January–March simulated actuals; April–December are forecast.
2. Update the editable inputs in **Sales Input** and **Finance Input**. Set the closed-month count in **Control** only when the month's inputs are complete. April simulated actuals are preloaded for testing.
3. Switch **Base / Upside / Downside** in **Control**. Budget is the comparison; Outlook combines closed actuals and the latest forecast for open months.
4. Follow the results through **Commercial** (revenue, contribution, price/volume/mix), **Finance** (linked P&L, balance sheet, cash flow and funding), and **Checks**. Save a dated copy if you want to retain a forecast snapshot.

## Acceptance checks

| Test | Expected result |
|---|---|
| Saved Base; three closed months | Balance sheet ties across all twelve months. Minimum cash is VND 12.0m in June. |
| Change the scenario, keep three months closed | January–March actuals do not change. Downside first falls short of the funding requirement in May by at least VND 55.83m. The workbook does not present the unfinanced future path as a valid cash forecast. |
| Move the Actual cutoff from 3 to 4 | April net sales change from VND 86.604711m (forecast) to VND 93.990088m (Actual). January–March stay unchanged. |
| Delete the selected April DSO assumption in a copy | Cash is not reported from April; zero is treated separately as a valid assumption. |
| January variance tie-out | Net-sales and contribution bridges reconcile within VND 0.000001m. |

Verify the published package, saved Base calculations and chart references with Python 3 (no extra dependencies):

```sh
python3 scripts/verify_vietnova_excel_v2.py site/public/downloads/VietNova_FPA_Excel_v2.xlsx
```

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

**Next cycle:** combine April DSO 28→42 with May Base DIO 25→30 to test the timing of borrowing and its cap. The separate timing case has not been recalculated in an engine.

## Design references

Methodology only; no sample workbook, third-party data or assets are bundled: [ICAEW Twenty Principles](https://www.icaew.com/technical/technology/excel-community/20-principles-for-good-spreadsheet-practice-2024-edition), [FAST](https://fast-standard.org/the-fast-standard/), [IBCS notation](https://www.ibcs.com/ibcs-version-2-0/), [F1F9 corporate model examples](https://www.f1f9.com/example-models/) and [Korven budget-versus-actual example](https://korvenconsulting.com/budget-vs-actual-report). The [Wall Street Prep cash-flow example](https://www.wallstreetprep.com/knowledge/demystifying-the-13-week-cash-flow-model-in-excel/) informed discussion of liquidity controls, not the scope or calculations of a weekly model.

The [SAP gross revenue variance method](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/5e23dc8fe9be4fd496f8ab556667ea05/57d3f69bc76247dab7131313c50bf485.html) informs the matched price/volume/mix ladder. New/lost SKU-channel pairs and the net revenue and contribution bridges are VietNova extensions.
