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

## Design references

Methodology only; no sample workbook, third-party data or assets are bundled: [ICAEW Twenty Principles](https://www.icaew.com/technical/technology/excel-community/20-principles-for-good-spreadsheet-practice-2024-edition), [FAST](https://fast-standard.org/the-fast-standard/), [IBCS notation](https://www.ibcs.com/ibcs-version-2-0/), [F1F9 corporate model examples](https://www.f1f9.com/example-models/) and [Korven budget-versus-actual example](https://korvenconsulting.com/budget-vs-actual-report). The [Wall Street Prep cash-flow example](https://www.wallstreetprep.com/knowledge/demystifying-the-13-week-cash-flow-model-in-excel/) informed discussion of liquidity controls, not the scope or calculations of a weekly model.
