# NovaBite Windows native acceptance kit

**Status: native result not yet observed.** This runbook tests a synthetic review-control training case. It never approves a payment, resolves RQ-05, authenticates signatures or alters the archived numeric Power BI report. The original reviewed workbook is pinned by the generator against source commit `54f80ddf1d4a1ad65f1ca3632d5ea845f89923b6`; use that workbook, not a same-named file from another directory or release. No workbook needs to be uploaded.

## 1. Set up isolated local output

Use Windows desktop Excel with `ISFORMULA` support, Power BI Desktop, Python 3.10+ and the existing exporter's `openpyxl` dependency. Use a writable local copy of the staging branch checkout. From the repository root in PowerShell:

```powershell
Set-Location cases/novabite-fdd/review/revision-guard
py -3 -m pip show openpyxl
# If absent, install the dependency into a virtual environment, then use its python:
# py -3 -m venv .venv
# .\.venv\Scripts\python.exe -m pip install openpyxl
py -3 -B accept_windows.py self-test
New-Item -ItemType Directory -Path .\native-cuts -ErrorAction Stop
py -3 -B build_revision.py ..\delivery\NovaBite.xlsx .\native-cuts\00-seed.xlsx
```

If `native-cuts` already exists, choose a new folder name and use it consistently. Do not overwrite the original workbook, seed, any saved cut or any evidence. Keep the same Excel calculation mode (Automatic) and workbook date system across all cuts. Each Save As is a new .xlsx file; after Excel's **Ctrl+Alt+Shift+F9** full dependency rebuild, save and close the copy, then reopen it for a spot-check without saving additional changes. Do not use LibreOffice or Excel for the web as native proof.

## 2. Make four distinct saved copies in Excel Desktop

Amounts below are **VND million**; signed EV, NWC peg, and the seller estimate (26,450 after fees) are unchanged throughout.

| Cut file | Only edits in this cut | Inventory | Modeled price | True-up | Gate | OPEN rows |
|---|---|---:|---:|---:|---|---|
| 01-baseline.xlsx | Review all 7 synthetic source rows; set metadata and paste all 7 keys as values | 2,950 | 26,100 | −350 | REVIEW | none |
| 02-stale.xlsx | Change Evidence!D6 to 2,800; bump source revision on rows 5, 6, 7, 9, 11; leave all old F cells | 2,800 | 25,950 | −500 | HOLD | 5, 6, 7, 9, 11 |
| 03-reattested.xlsx | Verify the revised synthetic evidence; paste only G5, G6, G7, G9, G11 into corresponding F cells as values | 2,800 | 25,950 | −500 | REVIEW | none |
| 04-linked-key.xlsx | Copy baseline; replace **F5** with the formula **=G5**, no other edit | 2,950 | 26,100 | −350 | HOLD | 5 |

**Baseline.** Open the seed, Save As `01-baseline.xlsx`. Use Signoff rows 5–11: B = literal number `1`; C = unique synthetic locator `SIM-LOC-05` through `SIM-LOC-11`; D = `Training Controller` (a fictional reviewer label); H = `SIM-DOC-R1`; I = an actual Excel date ≤ today's date, same date for this run. If unsure that Excel recognized a date, enter it as `=DATE(2026,1,31)` only on a blank scratch cell, copy, **Paste Special > Values** into I5:I11, and delete the scratch value. Never place a formula in the literal input range. Rebuild to populate G, then copy G5:G11 → F5:F11 using **Paste Special > Values**; rebuild again and save. All seven E statuses must be OK, F has literal strings, `Gate!B15` is REVIEW.

**Stale.** Open baseline, Save As `02-stale.xlsx` before editing. Change only `Evidence!D6` to 2800 and set H5/H6/H7/H9/H11 to `SIM-DOC-R2`. Keep all B–D, I and all F cells unchanged; do not copy new G into F. Rebuild and save. In Signoff, affected rows read OPEN, 8 and 10 stay OK. Capture the new numerics and status even though evidence is stale. (An inventory-only shock already invalidates these same five keys; the revision labels intentionally reflect the new synthetic evidence revision.)

**Re-attested.** Open stale, Save As `03-reattested.xlsx`. Inspect the scenario evidence and labels, then paste values into only the five affected F cells; skip F8 and F10. Do **not** edit source cells, H or I in this copy: this test isolates re-attestation after the source revision was recorded in the stale copy. Rebuild and save. Gates are checked at `Gate!B15`, model amount at `Bridge!C11`, true-up at `Gate!B12`; `Signoff!E5:E11` contains the seven status values. If the review date changes, this controlled comparison changes too; restart the scenario instead of mixing dates.

**Formula negative.** Open baseline again, Save As `04-linked-key.xlsx`, enter `=G5` in `Signoff!F5`, rebuild and save. The displayed text may look identical to the copied value, but formula-backed F5 is not a valid attestation. Row 5 is OPEN. A receipt for this copy correctly captures HOLD, not REVIEW.

## 3. Export exact bytes, check selections and negatives

From the same folder:

```powershell
py -3 -B accept_windows.py inspect .\native-cuts .\native-receipts
Get-Content .\native-receipts\frozen-identities.json
```

`inspect` calls the existing exporter and adapter. It checks signed numeric values, every open row, literal vs formula keys, same-price/different-gate transition, affected/unaffected row fingerprints, the three separate saved identities and the fourth negative, wrong receipt SHA and byte tampering. An unsaved formula refresh is not a save. Reject failures rather than editing a JSON receipt. The output folder must be new; failed content checks create nothing.

Archive `frozen-identities.json` separately in the controlled local evidence folder and record provenance (who reviewed the set, when, source revision, optional offline signature). This witness contains each raw **receipt** SHA-256, **workbook** SHA-256, and **adapter projection** SHA-256. The IDs perform integrity comparison, not user authentication. Do not get the expected digest from a file you are about to trust. Later verify against the separately retained copy:

```powershell
py -3 -B accept_windows.py verify .\native-cuts .\native-receipts C:\local-review\frozen-identities.json
```

## 4. Build and refresh a separate Power BI Desktop candidate

Start a new candidate PBIX or PBIP outside the archived report. In Power Query, paste `NovaBiteReviewTables.pq` into a blank function query named `NovaBiteReviewTables`. Create text parameters `SelectedAdapterPath` with an absolute path to one `NN-*.bi.json`, and `ExpectedReceiptId` from the separately retained manifest's matching `receipt_id`. After byte verification, create a connection-only query `ReviewCut` whose expression is `NovaBiteReviewTables(SelectedAdapterPath, ExpectedReceiptId)`. Create and load two reference queries named exactly `ReceiptHeaders` and `SignoffLines`:

```powerquery
= ReviewCut[ReceiptHeaders]
```

```powerquery
= ReviewCut[SignoffLines]
```

Ensure one active relationship `ReceiptHeaders[receipt_id] (1) → SignoffLines[receipt_id] (*)`, single direction. Expose header fields using `SELECTEDVALUE(ReceiptHeaders[gate_status])`, `SELECTEDVALUE(ReceiptHeaders[modeled_price])`, `SELECTEDVALUE(ReceiptHeaders[true_up])`, and `SELECTEDVALUE(ReceiptHeaders[receipt_id])`; show workbook hash and the literal nonauthorization boundary. Add a line-level table with row, item, status and source revision. One selected receipt, one header, seven rows: no folder import, no join that repeats/sums financial amounts, and no DAX that derives gate from price or open count.

Immediately before each model refresh, run the verifier against the archived manifest to check projection bytes. Refresh each cut independently with matching path and ID; wait for successful **Close & Apply** and **Home → Refresh** in Power BI Desktop, then verify header identity and seven rows on the report canvas. A Power Query preview alone does not count. Capture the three positive scenario views and the Excel formula negative. Then deliberately select stale adapter path with the baseline expected receipt ID and try a refresh: expect `Receipt identity or gate mismatch`. Capture the refresh error. A failed refresh may leave old cards visible; those are not evidence of success. Restore the correct stale ID and prove one successful refresh afterward. On a disposable copy only, append whitespace to a projection without altering its JSON receipt ID; the verifier must reject its bytes before Power BI is asked to import it. Do not edit the adapter to make it pass or save the intentionally mismatched model as the deliverable.

## 5. Release gate

Fill in [the desktop evidence template](WINDOWS-NATIVE-EVIDENCE.md) after observing the native runs. Keep the .xlsx files, candidate report, screenshots and human notes private/local. The script can verify saved values and linkage only; a portable test or CSV is not proof that native Excel or Power BI ran. Even a good training run is not evidence against any bank account or authorization to pay.
