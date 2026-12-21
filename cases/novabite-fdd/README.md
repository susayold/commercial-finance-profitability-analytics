# NovaBite Foods | Deal lead briefing

**[Earnings and settlement review](review/README.md)** · [Editable Excel and five-page Power BI](review/NovaBite-review.zip)

## Run the case locally

1. [Download the repository ZIP](https://codeload.github.com/susayold/commercial-finance-profitability-analytics/zip/refs/heads/main). Extract it and open a terminal in the extracted repository folder, the one containing `cases/`.
2. Start the local server:

   ```sh
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

   If your Windows Python launcher is `py`, use `py -3 -m http.server 8000 --bind 127.0.0.1` instead.
3. Open [the local site](http://127.0.0.1:8000/cases/novabite-fdd/web/) in a desktop browser and choose **Review the decision**.

[Site HTML source](web/index.html) shows the code on GitHub. Use the local address above to run the site.

[Power BI decision review (source)](powerbi/README.md) adds two desktop report pages for the modeled decision and PO evidence. Microsoft JSON schemas and source reconciliation pass; [Desktop engine tests](runtime/desktop.csv) pass. Visual interaction remains unverified.

**Continue diligence. Hold price approval. RQ-05 is OPEN.** Under signed terms, the modeled buyer payment is **VND 26.100bn** versus the **VND 26.450bn** seller estimate: a modeled **VND 0.350bn downward true-up**. No payment is approved. Obtain count and reserve evidence for the **VND 250m inventory adjustment** before approving settlement.

- **Supported synthetic adjustment:** The first review path opens the D23 formula and shows **VND 50m** of additional NWC, a modeled payment of **VND 26,150m**, and a **VND 300m downward** true-up. In the simulator, **PO A only** returns **VND 26,100m** with a **VND 350m downward** true-up.
- **Missing goods receipt:** The second path withholds the modeled payable and true-up and opens the original tracker at **01_Tracker!E12 (RQ-05 OPEN)**. Neither path closes the evidence request, updates Excel, or approves settlement.

[Download the original Excel workpaper](NovaBite_FDD.xlsx) · [Download the separate cutoff scenario XLSX](NovaBite_Cutoff_Scenario.xlsx) · [Review slides](NovaBite_Deal_Review.pptx) · [Request log](request-log.md) · [Public deal benchmark](public-benchmark.md)

**Slide 5 summarizes the workstreams.** Aging and sales alone do not close RQ-05. Before issuing the final NWC certificate, use the [complete RQ-05 checklist](request-log.md): tie counts to the ledger at the same cutoff, roll later counts back using dated events, verify title and any matched supplier liability, and support net realizable value (NRV) and reserves.

The read-only workbook inspector shows saved values, native formulas and the pinned XLSX number and date formats. In the downloaded companion workbook, C7:C9 control PO scope, prior GRNI coverage and receipt support. The signed-case workpaper is unchanged. [Source cells, formulas and checks](cutoff/workbook/README.md).

### Verify locally (optional)

From the extracted repository root, run these read-only checks with Node.js 24. No packages or local server are needed.

```sh
node cases/novabite-fdd/web/check-decision-proof.mjs --self-test
node cases/novabite-fdd/web/check-scenario-history.mjs --self-test
```

The first verifies the workbook checksums and the two decision paths. The second tests Back, Forward and fresh links. These checks do not recalculate Excel or verify browser layout.

[Archived Pages Excel preview](https://susayold.github.io/commercial-finance-profitability-analytics/deals-work-sample/novabite-fdd.html) is a superseded snapshot: its RQ-05 still shows `CLOSED`. Use the draft above for the current `OPEN` tracker.

**Original workbook label note:** In the original workbook, “Final signed cash payment” and “Buyer final” mean a modeled amount under signed terms. RQ-05 is open; neither label authorizes payment or establishes a binding settlement.

**Lưu ý về nhãn trong Excel gốc:** Trong Excel gốc, “Final signed cash payment” và “Buyer final” chỉ là khoản trả theo mô hình dựa trên điều khoản đã ký. RQ-05 vẫn mở; các nhãn này không phải phê duyệt hoặc xác nhận khoản thanh toán cuối cùng.

![Synthetic deal: RQ-05 OPEN, payment not approved. Under signed terms, modeled buyer payment is VND 26.100bn and modeled true-up is −VND 0.350bn.](preview/decision.svg)

[01 · Find the root cause](#01-root-cause) · [02 · Try the workbook](#02-excel-walkthrough) · [03 · Review the evidence](#03-decision-and-evidence)

> Synthetic buy-side diligence exercise. All NovaBite records are illustrative. Figures are VND bn unless noted. Closing date: 31 January 2026.

[![Original Excel ReadMe showing modeled cash under signed terms and the modeled true-up](preview/review.jpg)](preview/review.jpg)

*Original Excel screenshot: “Final signed cash payment” / “Buyer final” are workbook labels for the modeled VND 26.100bn, not evidence of approval. RQ-05 is OPEN.*

## 01 Root cause

### Inventory eligibility drives the true-up, not a change in enterprise value

**Review gate (current draft workbook):** RQ-05 is **OPEN** until the count, aging and reserve support is obtained. The three open workbook tracker rows are a count of the simulated tracker only, not clearance of the broader [open request log](request-log.md). The draft workbook fixes this status without changing the modeled payment under signed terms or the modeled true-up. The draft eight-tab browser inspector and Excel download show the revised tracker.

**Cutoff decision: keep RQ-05 open until the stock and supplier liability are matched.** The workbook's VND 26.100bn buyer payment is modeled, not a supported final certificate. Match PO line, goods receipt, transfer of title, supplier invoice, subledger and any GRNI reversal to one obligation. GRNI means goods received not invoiced. An invoice reclassifies the same obligation from GRNI to trade AP; it does not create a second liability.

Try the [separate synthetic exercise](cutoff/synthetic_matched_purchase.json). A post-close ledger snapshot and its postings roll back to VND 100m GRNI and zero AP at the reference instant. The matched VND 100m inventory and VND 100m new eligible GRNI therefore move operating NWC and payment by **zero**. If the entire liability was already included, the same stock reinstatement alone would add VND 100m to modeled payment. If PO/title, invoice or balance support fails, the tool returns **OPEN** and withholds the settlement result. Reserve-driven inventory reductions do not automatically reduce the payable, and the same issue does not flow through historical EBITDA or debt-like items.

From the repository root (Python 3.10+, no external dependencies):

```sh
python3 -B cases/novabite-fdd/cutoff/novabite_inventory_close.py --test
python3 -B cases/novabite-fdd/cutoff/novabite_ap_grni.py --test
python3 -B cases/novabite-fdd/cutoff/novabite_ap_grni.py --fixture cases/novabite-fdd/cutoff/synthetic_matched_purchase.json
```

**Single obligation, single bucket:** The fixture requires explicit operating-NWC classification under the assumed purchase agreement and a documented zero same-PO overlap with debt-like items or seller fees. Unknown classification, missing attestation or a nonzero overlap yields OPEN, not an automatic reclassification. The tool cannot discover unreported per-PO overlap in aggregate balances; reconcile the supporting schedules first.

The [reference output](cutoff/synthetic_ap_grni_result.json) is a training sensitivity, not evidence of how the original VND 250m inventory adjustment was composed. The [signed Cobham/Lockman purchase agreement, Exhibit A §§4–5](https://www.sec.gov/Archives/edgar/data/1493594/000119312511277426/d207460dex21.htm#:~:text=For%20goods%20received%20but%20not%20invoiced) illustrates a contract-specific treatment of GRNI and consistent NWC classification, not a term of the simulated NovaBite agreement.

**Separate multi-PO control:** the [PO-to-GL reconciliation exercise](cutoff/PO_GL_RECONCILIATION.md) matches a scoped PO population, allocated GL balances and applied bank remittances. Its two-PO training case adds VND 50m to modeled buyer payment; missing evidence, duplicate allocations or a wrong payee return `OPEN`. The original workbook and the one-PO zero-change exercise above are unchanged.

Both closing views use the **same cutoff, signed EV and NWC peg**. The difference comes from the balances that qualify at close, not a change to FY2025 earnings. Inventory explains **250m of the net 300m NWC reduction (83%)**.

| Same-date closing line | Seller estimate | Modeled buyer close | Impact on NWC |
|:---|---:|---:|---:|
| Trade receivables | 1.400 | 1.420 | +0.020 |
| Eligible inventory | 3.200 | 2.950 | **−0.250** |
| Transferable prepayments | 0.200 | 0.180 | −0.020 |
| Trade payables | 1.750 | 1.770 | −0.020 |
| Operating accruals | 0.650 | 0.680 | −0.030 |
| **Operating NWC** | **2.400** | **2.100** | **−0.300** |

**What the model cannot prove:** the fixture describes a count and reserve basis but cannot split 250m between quantities, cutoff, unit valuation and reserves. It does not establish a physical loss, obsolescence or FY2025 expense. Request the SKU count-to-ledger bridge, aging and expiry, receiving/shipping logs around close, and post-close sales and returns. Reconcile quantities first, then price and reserves, so the same exception is not counted twice.

### Keep three decisions separate

- **Modeled settlement bridge:** −300m NWC, +50m eligible cash, −50m debt-like CapEx payable and −50m seller fees → **−350m** true-up. Cash and debt-like changes cancel out, so unchanged net debt does not mean underlying balances were unchanged.
- **Price:** standalone EBITDA is **3.650** (3.600 reported + 0.250 one-off − 0.120 non-operating gain − 0.080 replacement cost). Exclude the unsupported 0.150 seller adjustment and 0.200 buyer synergy. At 8.5×, **31.025** is the indicative EV and **26.525** is the hypothetical renegotiated payment (`06_Closing!D25`); neither changes the **30.600** signed EV or the signed-mechanism baseline (`06_Closing!D23`). Before changing an adjustment to `ACCEPTED` in `03_QoE`, tie each historical event to the correct period and its distinct journal and, where applicable, invoice lines, and allocate any shared document amounts only once: the workbook does not detect duplicate historical events.
- **Peg:** **2.400** is the signed/12-month reference; Q4 averaged **3.033**. This warrants comparing seasonal balances under a consistent policy, but is not evidence to unilaterally change the signed peg.

**When the 8.5× EBITDA method applies.** The editable copy shows `Multiple not meaningful` in `06_Closing!C11` and `D25` when supported standalone EBITDA is zero or negative and the other inputs are present; the historical original still shows the arithmetic. This does not change the earnings figure or the signed-case bridge. With positive EBITDA, the hypothetical equity payment can still be negative when closing deductions exceed indicative EV. That is not payment authorization.

## 02 Excel walkthrough

[![Original Closing sheet with yellow inputs and teal modeled cash payment and true-up rows](preview/closing.jpg)](preview/closing.jpg)

*Original Excel screenshot: the “Buyer final” column shows the model under signed terms. The VND 26.100bn and −VND 0.350bn are not a cleared payable or binding settlement.*

| Formatting | How to read it |
|:---|:---|
| Pale yellow with blue numbers | Editable assumptions, e.g., buyer eligible inventory in 04_NWC!E31 |
| Teal bands | Calculated outputs. Do not overwrite. |
| Right alignment and parentheses | Compare by column; parentheses are deductions or negative changes. |
| OPEN, MISMATCH, Input needed | Resolve the evidence gap; a missing figure is not zero. |

**Use the seller estimate after fees.** `06_Closing!C22` is VND 26.600bn before seller fees. `C23` already subtracts VND 0.150bn, leaving **VND 26.450bn**, the amount used in the true-up (`E23`). `07_QA!F17` refers to this after-fee amount; do not deduct the fee again.

1. Start in **00_ReadMe**. Open **06_Closing** to see payment, then trace to **04_NWC**, **05_NetDebt** and **03_QoE**.
2. In a copy, change **04_NWC!E31** from **2.950 to 3.050**. **06_Closing!D23** becomes **26.200** and the true-up is **−0.250**. Seller estimate stays **26.450**.
3. Clear the input instead: the buyer result asks for input. Reopen the original to restore. **07_QA** compares with the baseline, so scenario edits can intentionally fail fixed expectations.

**Enter signed EV as a number.** In the separate editable copy, `06_Closing!C8` must be a nonnegative numeric amount in VND bn. Numeric-looking text is not a price, while an agreed numeric zero remains valid in a hypothetical input. A missing or invalid EV withholds both modeled payments and the true-up; it does not change the independent QoE analysis.

**Check source dates.** In the historical original, `06_Closing!F6` showing `Aligned` means only that the two header dates match. The editable copy requires both headers to be numeric Excel dates matching **31 January 2026**, the fixed date of the [synthetic closing support](synthetic_closing_evidence.csv). A matching header does not verify the dates of pasted balances; tie each balance to the source. Use a separate workbook based on independently dated balances for a different cutoff; don't relabel either copy.

**Match closing inputs by line ID.** The template uses fixed rows, not an automatic join. Match each line ID in the same-cutoff CSV to its worksheet row before editing amounts. Don't sort or paste the entire schedule over the template. In the original, `06_Closing!F7` showing `Unique IDs` does not verify row placement. The separate editable copy shows `ROW MISMATCH` and withholds modeled consideration and true-up if unique IDs are in the wrong rows. It does not verify the amounts pasted against an unchanged ID or authenticate evidence.

**Closing input signs in the historical original:** Enter trade payables and operating accruals in `04_NWC!D33:E34` as nonnegative amounts, including supported zero. Reconcile and normalize credit-negative GL balances before pasting: the workbook subtracts these inputs and checks that they are numeric, not that their signs are valid. The resulting net NWC can legitimately be negative.

[Download the separate editable copy with input-sign, QoE evidence, closing date and row-ID checks](NovaBite_FDD_Editable_Input_Sign_Checks.xlsx). The separate copy requires nonnegative saleable inventory (`04_NWC!D31:E31`), trade payables and accruals (`D33:E34`). A negative input blocks the affected side and withholds the true-up; the other side can still display. Supported zero inventory is valid, and total NWC can still be negative. The historical web viewer and original download are unchanged. Neither workbook authorizes payment while RQ-05 remains OPEN. To rebuild the editable copy, use `build_editable_input_sign_copy.py`.

**QoE evidence in `03_QoE`.** The historical original checks only that the evidence cell is nonempty, so an `OPEN` placeholder can incorrectly enter the hypothetical valuation if you also mark its row `ACCEPTED`. The editable copy requires a text training ID beginning with `SIM-` and a nonblank suffix. Check the underlying evidence separately: an ID does not prove the add-back, and a proposal still marked `OPEN` contributes zero without resolving the dispute. This check never changes the signed EV or signed-mechanism payment. **QoE class.** The historical original can include Q-05 if its class is changed and its decision is set to `ACCEPTED`. The editable copy reserves the Q-05 template row and excludes the same Q-05 ID or reference if pasted elsewhere. Buyer synergies always stay out. Other accepted adjustments must be classed `SELLER` or `STANDALONE`; their signed amounts, including supported zero, are not changed by the check. Independently match the adjustment ID, class and evidence to the source; the workbook cannot recognize a completely relabelled source record.

**Closing cash is not historical QoE evidence.** `SIM-CLOSE-BANK` is the synthetic closing cash reference, not evidence of a historical P&L add-back. In a separate synthetic check, VND 100m less buyer cash lowers the modeled buyer payment under signed terms to VND 26.000bn and the true-up to −VND 0.450bn. Reusing the bank reference alone for an `ACCEPTED` VND 100m Q-04 add-back raises only the hypothetical payment by VND 850m (8.5×), from VND 26.425bn to VND 27.275bn. The workbook checks input format and status, not provenance. Tie the add-back to a dated historical P&L entry and supporting records. RQ-05 remains OPEN.

## 03 Decision and evidence

| Owner | Evidence and next decision |
|:---|:---|
| Inventory lead + controller | Tie count and valuation to the same closing inventory ledger. A VND100m reinstatement adds VND100m to payment only if eligible liabilities are unchanged. Reinstating the full 250m with liabilities unchanged would result in 26.350; a model scenario is not a legal right to withhold or pay. |
| Treasury and deal counsel | Confirm eligible cash, funded debt, CapEx payable and seller fees. Classify once. Unresolved disputes follow the hypothetical SPA. |
| Deal lead | Confirm signed EV and settlement conditions before issuing a final certificate. Treat arithmetic checks and diligence sign-off as separate decisions. |

[Simulated journal](synthetic_gl.csv) · [Seller trial balance](synthetic_seller_tb.csv) · [Closing evidence fixture](synthetic_closing_evidence.csv) · [QA results](qa_workbook.json) · [Generator source](build_novabite_fdd.mjs)

15 baseline checks and eight edited inputs passed on the reopened model. The baseline recalculated independently in LibreOffice; both FDD variants now pass all 15 baseline checks after a full rebuild in Microsoft Excel Desktop. The [original M&A screening](../../docs/MNA_ACCRETION_DILUTION.md) is unchanged.
