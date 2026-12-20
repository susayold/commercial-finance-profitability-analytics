# VietNova FY2027 C95 manual QA (experimental)

[Download the C95 QA workbook](VietNova_FPA_FY27_C95_QA.xlsx). Download the `.xlsx` file itself, not the GitHub page. In a full draft ZIP, extract the archive and open `qa/vietnova-fy27/VietNova_FPA_FY27_C95_QA.xlsx`.

| File | SHA-256 |
| --- | --- |
| Experimental C95 QA workbook | `0433fb2620c31f91133a4b0826a360f23d6ddab7e2da98afeeac081cdaaffcab` |
| [Official saved FY2027 Base workbook](../../site/public/downloads/VietNova_FPA_Excel_v2.xlsx) | `b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e` |

This is a manual spreadsheet test copy, not the official workbook, a release, or a web preview. The Manager and browser workbook still show the existing saved Base file identified above. The browser does not load or recalculate this experimental file. Do not replace the workbook under `site/public/downloads/` or copy the test file into the website.

## Windows Excel check (pending)

Open a disposable copy in desktop Excel, keep `Control!C5 = Base`, and run **Formulas → Calculate Now** after each edit. Enter a whole-number cutoff in `Control!C6`. `Finance Input!C95` is the historical cash-floor input in VND millions; each forecast month's selected floor comes from row 52 instead.

| Numeric cutoff `C6` | `C95` | Expected after recalculation in the QA copy |
| --- | --- | --- |
| 3 | 12 (saved Base) | 12 monthly checks pass. |
| 0 | Clear the cell | No actual months are closed. All 12 forecast months reconcile; reported January cash is VND 33.671333m and December cash is VND 32.728672m. The original workbook passes none in this test. |
| 3 | Clear the cell | The historical floor is required. Reported cash is withheld and no monthly check passes. |

Use a real numeric `0` for cutoff 0, not blank or text `"0"`. Do not use zero as a substitute for an unknown floor. Clearing the selected January forecast floor (Base input `Finance Input!D53`) still blocks reported January cash at cutoff 0.

Read reported cash in `Finance!D45:O45` and each month's reconciliation in `Checks!D17:O17`. `CFO View!C7` is input readiness, not reconciliation. A withheld cash result is not zero. Discard the copy, or restore C6 = 3 and C95 = 12; restore D53 = 12 if you cleared it.

Package comparison changed only `Finance!D84:O84` formula text and preserved the saved Base results. The exact QA copy passed reopened spreadsheet-engine checks; opening and recalculation in Windows Excel remain unverified.
