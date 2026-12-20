# VietNova FY2027 C93 manual QA (experimental)

[Download the C93-only QA workbook](VietNova_FPA_FY27_C93_QA.xlsx). Download the XLSX itself, or extract the draft ZIP and open `qa/vietnova-fy27/c93/VietNova_FPA_FY27_C93_QA.xlsx`.

| File | SHA-256 |
| --- | --- |
| Experimental C93 workbook | `3ac96c893d3e1aacee4ad2ef65ff8118b01d067d1fbb4cbaef166515f5202aa9` |
| [Official saved FY2027 workbook](../../../site/public/downloads/VietNova_FPA_Excel_v2.xlsx) | `b58f2699c6e9eec85fe6a33e684119788f0eba009bad7649d7275c0df35bbf7e` |

This is a standalone manual test, not an official download or a new browser snapshot. It was derived from the official workbook, not from the C95 experiment; the C95 requirement is unchanged. The Manager and web viewer still show the official saved Base and cannot replay these edits. Do not replace the public workbook or snapshot.

## Windows Excel check (pending)

Make a disposable copy of the **C93 QA XLSX**. Keep `Control!C5 = Base`, set the numeric cutoff in `Control!C6`, and run **Formulas → Calculate Now** after each change. `Finance Input!C93` is new-asset useful life in months, not a cash assumption.

| Numeric cutoff `C6` | `C93` | Expected after recalculation in the QA copy |
| --- | --- | --- |
| 3 | 30 (saved Base) | All 12 monthly checks pass. |
| 3 | Clear only C93 | January–March reported cash and three checks remain. April–December reported cash and total assets are withheld. With the other inputs intact, CFO View points to C93. |
| 4 | Clear only C93 | January–April reported cash and four checks remain; May–December reported cash and total assets are withheld. |

Clearing C93 at cutoff 3 in the **official** workbook instead withholds reported cash even for the three closed months. Use this table only for the separately named QA XLSX.

Check `Finance!D45:O45` for reported cash and `Checks!D17:O17` for monthly reconciliation. `CFO View!C7` is input readiness, not reconciliation. Withheld cash is blank, not zero; do not substitute provisional row 44. Discard the copy, or restore cutoff 3 and numeric C93 = 30.

## Scope and limits

Only 61 formula cells differ across `CFO View`, `Finance`, and `Finance Input`; the saved Base, charts, and styles were preserved. The trial requires a positive numeric C93 for all active forecast months, even when no new assets are commissioned. Whether to require the input only when relevant assets are commissioned, and whether to require whole months, are open policy choices. A positive fractional life follows the existing arithmetic; it is not endorsed as a policy.

The exact QA file passed 16 cases after reopening in a spreadsheet calculation engine. As one diagnostic example, a 2.5-month life leaves VND 0.2m unallocated on a VND 1m depreciation vintage in both versions; this is not booked depreciation or a policy recommendation. At cutoff 12, only four months of booked Actuals are available. Opening and recalculating in Windows Excel are not verified.
