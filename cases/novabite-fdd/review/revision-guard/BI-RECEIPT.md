# NovaBite: distinguish a modeled price from a reviewed receipt

**Candidate-only.** This is a portable import contract, not a refresh of the archived Power BI report. Gate = REVIEW is a synthetic evidence state; **neither REVIEW nor HOLD authorizes payment**. Power BI's previously shipped Closing table reports numeric components. That alone cannot distinguish the last two scenarios below.

| Synthetic saved cut | Inventory | Modeled price | True-up | Gate | Open Signoff sheet rows |
|---|---:|---:|---:|---|---|
| Original evidence reviewed | 2,950 | 26,100 | −350 | REVIEW | None |
| Inventory changes, old keys retained | 2,800 | 25,950 | −500 | HOLD | 5, 6, 7, 9, 11 |
| Five affected items reviewed again | 2,800 | 25,950 | −500 | REVIEW | None |

Money: VND million. The last two cuts have **the same price, different evidence**. Never infer status from price, zero variance, or count of open attestations. Other input/bridge checks can cause HOLD even if all lines are OK.

## Prepare one selected receipt locally

1. Follow the parent revision-guard README to generate, recalculate, and save a disposable workbook. Run `export_review.py` on that saved workbook. V1 adds `receipt_schema` and an explicit `sheet_row` to each original attestation. Older unversioned receipts are **not** guessed: re-export from their original saved copy or keep them out of the candidate feed.
2. Retain the SHA-256 of the exact UTF-8 source JSON bytes alongside the reviewed snapshot/workbook identity in a separately controlled local check record. Generate the import projection from that selected source only:

   ```sh
   python bi_adapter.py reviewed-receipt.json new-bi-tables.json --expect-sha256 <recorded-receipt-sha256>
   python -m unittest -v test_bi_adapter
   ```

   Invalid input returns exit 2. The destination must be new. Never edit an old receipt or import a folder of retries. Byte hashes distinguish files but do not authenticate the issuer or provide review authorization. Do not obtain the expected digest from the untrusted file at import time.
3. Store the projection securely in the controlled folder for this review. If moved, compare its byte digest against the reviewed output or regenerate it deterministically from the pinned source and compare bytes before use. Power Query's expected receipt-ID check binds selections; **it does not independently authenticate the projection or recompute the source workbook/hash**.

## Candidate Power BI import (not run in Desktop)

Paste `NovaBiteReviewTables.pq` into a blank query as the function named `NovaBiteReviewTables`. Add two text parameters: `SelectedAdapterPath` (absolute local output location), `ExpectedReceiptId` (reviewed raw receipt SHA). Create connection-only staging query `ReviewCut = NovaBiteReviewTables(SelectedAdapterPath, ExpectedReceiptId)`. Create two reference queries `= ReviewCut[ReceiptHeaders]` and `= ReviewCut[SignoffLines]`.

- Header grain **one row per selected receipt**; detail grain **one row per (receipt_id, signoff_row)**. Make a single-direction 1:* relationship on receipt_id. Keep the header/lines separate. **Do not join and sum repeated prices**, and do not aggregate exports of multiple snapshots/retries; select exactly one. Use SELECTEDVALUE on receipt ID, modeled price and status. Show gate and source revision beside the simulated amount. Label timestamps as UTC export time: not an approval or economic as-of time.
- Numerical header facts are required, finite values (including true zero). Null numeric input is rejected, not filled with zero. A missing reviewed fingerprint or source revision on OPEN lines may stay null. Invalid/missing sources are errors, not PASS, OK or the last receipt. Refresh failure can leave an old report cached: verify expected receipt ID **and successful refresh** before interpreting a displayed card. `payment_authorized=false` means the data flow never authorizes transfers.
- Keep evidence digests only, not raw review keys, reviewer identity or evidence locators from the workbook. A source revision may itself contain a locator; restrict file and model access accordingly. No upload needed.

### Acceptance

The synthetic tests exercise the real Python exporter on wholly synthetic, in-memory saved cells, plus adapter CLI/schema rejections and 1:7 linkage. They do **not** prove formula recalculation, verify source signers, or execute Power Query in Desktop. Native acceptance requires three actual Excel saved/recalculated copies and a separately built candidate report showing the two 25,950 cuts with different receipt IDs, workbook identities, statuses and the five affected lines. The previous archived watcher does not read this mapping; do not replace its workbook or report to claim parity.
