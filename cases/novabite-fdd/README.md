# NovaBite Foods | Buy-side financial due diligence

**Recommendation: approve further diligence, not the purchase price.** The synthetic close shows VND **26.100bn** payable under the signed base, against a seller estimate of **26.450bn**. The **0.350bn downward true-up** reflects a 0.300bn working-capital difference and 0.050bn in additional seller fees. Do not revise the signed base price without a documented renegotiation.

**To:** Deal lead and Finance review team  
**Scope:** Simulated acquisition of 100% of a standalone snack-food company. FY2025 trailing financials; 31 Jan 2026 assumed closing measurement date. VND bn unless noted.  
**Evidence boundary:** NovaBite and its records are synthetic. No client data or real mandate. A separate [Terrasoul public benchmark](public-benchmark.md) examines a real deal mechanism without mixing its data into NovaBite.

## Decision brief

| Topic | What the model shows | Decision / next action |
|---|---|---|
| Maintainable earnings | 3.600 reported EBITDA + 0.250 one-off expense − 0.120 non-operating gain − 0.080 replacement standalone cost = **3.650**. A 0.150 seller add-back remains open; 0.200 buyer synergy stays outside standalone EBITDA. | Deal lead: use 3.650 for an **indicative** 8.5× valuation discussion only. Keep the 30.600 signed base separate. |
| Working capital | The twelve-month normalized average is **2.400**, used as the simulated signed peg. Buyer final NWC is **2.100**. The Q4 average is higher (3.033), so the full-year average is not a universal answer. | Financial diligence lead: reconcile monthly balances and inventory aging to the closing basis. Test a like-season basis before using an alternative peg in negotiation. |
| Net debt and fees | Both views show **4.000** net debt. In the buyer case, eligible cash rises by 0.050 and debt-like items also rise by 0.050. Separate seller fees rise from **0.150 to 0.200**. | Treasury and legal: obtain payoff letters, cash restrictions and evidence for fees; check whether each item belongs in cash, debt, NWC or seller fees once only. |
| Settlement | Signed EV **30.600** less net debt **4.000**, less NWC adjustment **0.300**, less fees **0.200** = **26.100**. If parties renegotiate EV to **31.025**, the same inputs imply **26.525**. | Do not treat the indicative price as contractually payable. Keep full approval on hold pending high-priority evidence and review of the settlement certificate. |

## Start here

1. Read this decision brief or open the [five-slide deal review](NovaBite_Deal_Review.pptx).
2. Open the [editable FDD workbook](NovaBite_FDD.xlsx) and follow its evidence tracker. Trace the source extracts into reported earnings, working capital and the close.
3. Use the [request log](request-log.md) to resolve open exceptions before relying on a changed input.
4. For a third-party example of the distinction between deal mechanics and the amounts later reported, read the [Terrasoul public benchmark](public-benchmark.md).
5. [Original NovaBite M&A screening](../../docs/MNA_ACCRETION_DILUTION.md) remains unchanged. It addresses financing and buyer EPS and has a different purpose than diligence.

### Review controls

- Keep the seller estimate and buyer final calculation on the same closing measurement date; the true-up is final payment minus estimated payment.
- An incomplete required input should not turn into a green check or a zero-valued adjustment. Blank data and an evidenced zero are different.
- Edit inputs on a copy. A 0.100 increase in buyer NWC increases signed payment by 0.100 with everything else fixed. Changing indicative EBITDA may move model valuation but must not move the signed EV. Include each closing balance only once.
- Test in Excel Desktop before real use. These workpapers do not constitute accounting, legal, or investment advice.

### Make a reviewer copy

Download the workbook and edit the yellow cells. Start with buyer working capital in `04_NWC!E30:E34`, closing cash/debt/fees in `05_NetDebt!E9:E13`, or the illustrative multiple in `06_Closing!C9`. Leave formula cells and the simulated signed EV/peg unchanged unless intentionally testing different contract terms.

- To see the price bridge respond, increase buyer inventory in `04_NWC!E31` from **2.950** to **3.050**: signed final payment moves from **26.100** to **26.200**.
- Clear that buyer inventory cell instead: the signed final price asks for input. Re-enter **0** to test an evidenced zero rather than missing data.
- The exact checks in `07_QA` describe the base fixture. They may differ when a scenario intentionally changes an input.

The source extracts are available as the [simulated journal](synthetic_gl.csv) and [simulated seller trial balance](synthetic_seller_tb.csv).

For traceability: [simulated closing evidence](synthetic_closing_evidence.csv), [run results](qa_workbook.json) and [model-generation source](build_novabite_fdd.mjs). The generator uses `@oai/artifact-tool`. It is not needed to use the workbook. The baseline and eight input-edit tests were verified on a reopened XLSX in the spreadsheet engine. Microsoft Excel Desktop was not tested.
