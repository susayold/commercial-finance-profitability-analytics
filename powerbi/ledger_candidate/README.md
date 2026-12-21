# VietNova | FY25 verified-ledger Power BI candidate

**Additive and bounded.** This professional report tracks the FY25 simulated operating ledger only. It does not repair or replace the older 11-page Power BI archive, update the superseded non-BI release, or bring the FY27 workbook into the FY25 model. Approved source evidence remains the immutable repository snapshot, not real ERP or close evidence.

## Open and review (Power BI Desktop, Windows)

1. Extract the whole folder, keep both model/report siblings, open [VietNova_FY25_Ledger.pbip](project/VietNova_FY25_Ledger.pbip) in current Power BI Desktop with enhanced PBIR/TMDL, and select **Refresh**.
2. **01 Commercial performance:** Clear report/page filters and any chart or table selections for the full-year view. The cards show simulated actual revenue **80.110 VND bn**, approved FY_BASE budget **84.601 VND bn**, and weighted actual contribution margin **22.54%** at the authored display precision. The report compares actual revenue against the approved plan only, not a canonical Base scenario or an invented contribution budget. Three channels’ weighted margins fall below the 25% hurdle: Marketplace **9.48%**, D2C **22.97%**, and Modern Trade **24.71%**. Marketplace fee share of **13.08%** is a cost driver to check, not a standalone causal explanation or approval.
3. **02 Ledger and allocation proof:** Clear both dropdowns to verify full-year **Actual contribution**: **18.057 VND bn** at the card’s three-decimal display precision, from **18.05651733893 VND bn** underlying. Then select a reporting month and commercial channel, inspect source invoice LineID(s), compare actual vs plan and check the listed allocations. The table shows IDs as text, not drill-through links: find the exact `LineID` in [fact_sales.csv](../../data/finance_model/final_v1/fact_sales.csv), then match `MonthStart × ChannelKey × SKUKey` in [fact_budget.csv](../../data/finance_model/final_v1/fact_budget.csv) with `ScenarioKey = BUDGET` and `ForecastVersionKey = FY_BASE`. These dropdowns filter Page 02 only; they do not carry over to Page 01. Contribution after corrected COGS, channel fees, trade spend and fulfilment ties each source line. Weighted CM is contribution / net revenue, not average row margin. Distinguish missing records from real zero.
4. **Desktop acceptance stays open** until native refresh, DAX, chart/table clipping, interactions, blank/zero and page-level visual QA pass on Windows. The Linux build proves static contracts; it does not generate a verified PBIX/PDF or change live Pages.

## Rebuild / audit

At root, Python 3.10+ standard library:

    python -B powerbi/ledger_candidate/build.py --check powerbi/ledger_candidate/project
    python -B powerbi/ledger_candidate/qa.py --repo .
    python -B powerbi/ledger_candidate/build.py --write new-vietnova-fy25-powerbi

Pinned source is [data/finance_model/final_v1](../../data/finance_model/final_v1), with manifest integrity tested against CRLF-canonical or exact bytes, 720 unique operating invoice IDs, 720 unique approved budget keys, and complete month × channel × SKU coverage. The model embeds the tested snapshot in 4 typed tables. Refresh reads that snapshot; changes require rebuilding the source, not editing the GitHub web preview or one label. Rebuild rejects duplicate IDs/keys, missing or orphan grain, a wrong entity/version and mismatched contribution arithmetic.

Source audit and known blockers belong in the [archive architecture note](archive_audit/README.md). The old archive’s relationship direction, key/sort declarations and sparse date behavior are **not** declared fixed by this candidate. Design references: owned Credit Portfolio Monitoring/SME, adapted to the VietNova commercial finance format; Microsoft [Power BI projects](https://learn.microsoft.com/power-bi/developer/projects/projects-overview) and [PBIR](https://learn.microsoft.com/power-bi/developer/projects/projects-report).

