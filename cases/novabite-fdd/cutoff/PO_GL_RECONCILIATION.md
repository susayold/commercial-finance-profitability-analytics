# NovaBite multi-PO cutoff reconciliation

**Result: continue diligence; do not approve price.** This is a separate synthetic sensitivity. It does not replace the workbook's VND 26,100m buyer payment, the existing one-PO +100m inventory / +100m GRNI case, or the open RQ-05 evidence request.

## What changed in the simulation

| Selected PO | Inventory reinstated | Same-PO GRNI at closing | Already in base | Incremental GRNI | NWC / payment change |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | +100 | 100 | 0 | +100 | 0 |
| B | +50 | 50 | 50 | 0 | +50 |
| **Total (VND m)** | **+150** | **150** | **50** | **+100** | **+50** |

Baseline buyer cash 26,100 + 50 = **26,150**; seller estimate remains **26,450**; modeled true-up **−300**. Signed EV, peg and historical adjusted EBITDA are unchanged. The two distinct payments (100 and 50) allocate one later bank debit of 150. Post-close cash payments support the liability roll-back; they are not extra closing deductions.

**Partial prior coverage (synthetic alternative).** If 20 of PO B’s 50 in closing GRNI is already in the buyer’s base, reinstating 50 of inventory adds only 30 of GRNI (50 − 20). With PO A still netting to zero, modeled NWC rises by **VND 20m**. The same 20 booked to trade AP instead does not pass if the invoice was posted after cutoff, even if the GL totals tie. That mismatch returns `OPEN` and withholds the modeled amounts. This example does not resolve RQ-05 or explain the original inventory adjustment.

## How to reproduce

Run from this directory with Python 3.10+ (standard library only):

```sh
python3 -B novabite_inventory_close.py --test
python3 -B novabite_ap_grni.py --test
python3 -B reproduce_pinned_duplicate.py
python3 -B novabite_po_gl.py --test
python3 -B novabite_po_gl.py --fixture synthetic_po_gl_batch.json
```

`reproduce_pinned_duplicate.py` shows why independent single-PO results are not additive: two different envelopes reuse the same stock, GL allocation and journal evidence, and the one-PO engine returns +100 each. The batch refuses that duplication. See [saved result](synthetic_po_gl_batch_result.json).

**Seller input basis.** Map `seller_unit_cost` to gross cost per unit before any booked reserve. Record the booked reserve once in `seller_reserve` (the lot total). Before using the result, tie `seller_units × seller_unit_cost − seller_reserve` to the seller’s net inventory ledger balance for that lot at the same cutoff. Do not input an already-net unit carrying cost and deduct the reserve again.

Try these edits in a copy of the fixture and rerun the last command. Each should return `OPEN` (exit 2), with no numeric payable or true-up:

- Remove A's `goods_receipt` evidence or delete B from `matched_purchases` without changing the independent manifest.
- Move the 50m GL allocation from B to A and swap their supplied prior-coverage values while leaving the independently listed allocation unchanged.
- Replace the 150m bank record's source evidence or payee with an unrelated value even though its date and amount still match. Alternatively remove the bank row and both payment postings while leaving the independent remittance manifest intact.

## Decision and evidence limits

Use one timezone-qualified closing instant for stock titles, selected GL balances and both closing views. An independent GL row without `as_of` inherits the population manifest’s cutoff; if a row declares `as_of`, it must be the same instant. Bank value times belong to the later roll-back and must match the observed remittance and the applied PO. The PO, GL and bank registers are separate **synthetic controls**, not independent real-world verification or authentication. The GL subtotals cover only the selected PO scope, not the full AP, GRNI, debt-like or fee balances on the trial balance.

**Shared GL liabilities.** One evidenced closing liability can cover several independently matched POs for the same legal supplier. A pooled GL account can include several suppliers; reconcile it to separately evidenced supplier liabilities before importing it into this exercise. One liability row allocated across legal suppliers returns `OPEN` even when GL amounts and bank remittances tie. The batch `--test` command above checks that the same-supplier split and the separate-liability case reconcile, and that a cross-supplier split of one liability withholds the modeled amounts. It does not authenticate the underlying invoices.

**Amount basis.** Normalize every numeric input to integer VND millions before importing it. The batch accepts the optional `amount_unit: "VND million"` declaration on its envelope, base closing and population manifest, and on direct monetary records: closing lots and seller/buyer balances; PO and AP/GRNI snapshots; GL lines, allocations, journals and remittances. The fixed GL bucket-totals map remains closed to extra keys; declare its basis on the enclosing population manifest. An explicit incompatible declaration returns `OPEN`. A source document’s `currency` is not an amount-basis declaration. Keep it as provenance and reconcile conversion separately; this tool does not convert currencies or validate FX rates.

**Unit of measure.** Independently reconcile ordered, received and counted quantities, and verify that eligible unit cost and net realizable value (NRV) use that same unit of measure. The manifest checks the PO line total, not quantity and unit price separately. Equal totals can hide a quantity or rate mismatch and change eligible inventory.

**Full inventory population.** The independent manifest covers selected POs; it does not test whether `closing.lots` is complete. Tie the full SKU, lot and location population to the stock ledger at the same cutoff, reconcile the seller’s book control total, then bridge to the buyer’s eligible inventory total. An omitted base lot can lower both modeled prices by the same amount and leave the true-up unchanged.

**Internal transfers.** Obtain the full transfer register before payment approval. Match dispatch and receipt by transfer line, SKU, lot and quantity, then roll each location’s count back to the same cutoff. Staggered counts can show the same stock twice. A leg after a site’s count still belongs in the transfer register, but not in that site’s rollback window. The calculator checks the timing of supplied movements; it does not establish that the dispatch and receipt records are complete.

**Invoice identity across extracts.** Distinct evidence IDs and a matched bank debit do not prove distinct invoice lines. For a price decision, independently tie the legal supplier ID, issuer invoice number and invoice line to the PO/GRN and AP/GRNI records. Separately reconcile the sum of the documented payment allocations to the bank remittance. If invoice identity or the split is unverified, keep that diligence item `OPEN`. The archived example assumes disjoint lines and has no independent invoice-line crosswalk; its training result is unchanged.

**Fully invoiced vs. unbilled.** This exercise matches one full invoice to the scoped PO line. If that invoice was fully posted by the later AP/GRNI snapshot, but the same line still has a positive GRNI balance in that snapshot, the tool returns `OPEN` and withholds NWC change, buyer payable and true-up. A line independently confirmed as unbilled at the snapshot can still carry supported GRNI. Reconcile partial invoices or deposits and prepayments in a separate workpaper before using them in the close; this exercise does not determine their treatment. From this directory, run `python3 -B novabite_ap_grni.py --test` and `python3 -B novabite_po_gl.py --test` to reproduce the hold and the valid unbilled case.

The exercise permits operating NWC only. Unknown or mixed SPA classification, debt-like or fees overlap, unallocated GL/remittance balances, duplicate source liabilities and unsupported invoice or deposit treatments stay `OPEN`. It assumes disjoint lots and independently identified GRN/invoice lines. It does not infer actual SPA treatment, the cause of the original 250m inventory difference or any historical QoE charge. Do not issue a payment certificate from this illustration.
