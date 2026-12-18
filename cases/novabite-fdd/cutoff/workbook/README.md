# NovaBite cutoff scenario workbook

Open [NovaBite_Cutoff_Scenario.xlsx](../../NovaBite_Cutoff_Scenario.xlsx). Edit only the three yellow cells on **Cutoff scenario**: C7 selects PO B's scope, C8 sets whether its GRNI is already in the baseline, and C9 records assumed goods-receipt support for the included POs. Excel protects the two sheets against accidental edits, with no password. The [original diligence workbook](../../NovaBite_FDD.xlsx) is unchanged; this separate file never updates the closing workbook or approves payment.

| Training case | Operating NWC (VND M) | Buyer payable (VND M) | True-up (VND M) |
| --- | ---: | ---: | ---: |
| Both POs supported, B GRNI in the baseline | 2,150 | 26,150 | (300) |
| PO A alone | 2,100 | 26,100 | (350) |
| Both POs, B GRNI new at closing | 2,100 | 26,100 | (350) |
| Receipt unsupported or required input invalid | — | — | — |

PO A's 100m restored inventory and 100m newly included GRNI offset. B's restored inventory adds 50m only when its 50m GRNI already appears in the base close. The fixed seller estimate, signed EV, working-capital peg, fees, net debt and historical EBITDA stay unchanged. RQ-05 remains open; the scenario never creates a payable certificate.

**Sources and checks.** The Reference tab maps ten values to the pinned cells in the original draft XLSX and two PO lines to [the synthetic reconciliation result](../synthetic_po_gl_batch_result.json). Reconcile the original closing bridge, scenario price delta versus NWC and incremental GRNI at C30/D31/D32. With a valid scenario, all three are numerically zero. An unsupported scenario leaves the two scenario checks blank, not zero. The amounts are calculated formulas, not hard-coded case outputs.

**Reproduce.** Using the Codex artifact-tool workbook runtime, run the builder with `../../web/workbook-data.js`, `../synthetic_po_gl_batch_result.json`, and an output folder. Apply the spreadsheet formatter to the newly exported workbook using `set_default_font.py <xlsx> --middle --print-output 'Cutoff scenario' --print-input Reference`, then run `python3 protect_cutoff_scenario.py <xlsx>` and `python3 check_cutoff_scenario.py <xlsx>` (the latter uses LibreOffice headless on disposable copies). Protection is an editing guard, not a security feature.
