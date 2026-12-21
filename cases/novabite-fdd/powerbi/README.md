# NovaBite | Power BI decision review

**Synthetic buy-side diligence case; no settlement is approved. RQ-05 remains OPEN.** This additive viewer neither edits the Excel workpapers nor releases a price. Display amounts are in **VND million**, unlike the original workbook's VND billion.

## Open and verify (Power BI Desktop, Windows)

1. Download the draft ZIP and extract the whole folder. Open [NovaBite_FDD.pbip](project/NovaBite_FDD.pbip) in a current Power BI Desktop with enhanced PBIR/TMDL support, then select **Refresh**. Keep both adjacent folders. The project contains only validated, embedded synthetic rows: no absolute file paths, login, network connector, Power BI Service publication or paid custom visuals.
2. **01 Deal decision** defaults to supported training case A: additional NWC **50**, modeled buyer payment **26,150**, modeled downward true-up **(300)**. If the page is filtered to case B only, the cards and supported-PO chart have no modeled amounts; there is no zero substitute. The gate is independent of these values: both cases say **HOLD – RQ-05 OPEN**.
3. **02 Evidence trace** opens with no scenario chosen (shows both results). Use the page slicer to select A and trace the two PO lines. PO 07 includes **100** inventory and **100** extra GRNI; PO 08 includes **50** inventory, already has **50** GRNI covered in the baseline, and adds **0** GRNI. Choose B to see the missing receipt, no monetary detail, and the HOLD gate. The original source tracker is `01_Tracker!E12`; modeled price does not equal authorization.
4. Acceptance gate before external use: confirm the cards/tables render, step 3 changes the correct visuals, a true zero displays as zero, a withheld number remains blank, the tab labels and units are visible, and the 1440×900 desktop canvas has no clipping at Fit to page. **Windows Desktop opened in an isolated background session. The model refreshed and [DAX testing](../runtime/checks.json) confirmed both the true zero and the blank, including HOLD under both filters. Visual rendering and the interactive click path are not verified.**

## Rebuild / audit

From the repository root (Python 3.10+, standard library only):

    python -B cases/novabite-fdd/powerbi/build.py --check cases/novabite-fdd/powerbi/project
    python -B cases/novabite-fdd/powerbi/build.py --write new-novabite-powerbi

The builder reruns the existing Python PO–GL control against the case fixture, checks equality with the saved canonical result, reruns after removing a receipt reference, and fails if any of the needed comparison amounts are released in OPEN. It ties inventory minus incremental AP and GRNI to NWC, and ties that to the modeled payment and true-up. It embeds narrow result/trace records in TMDL with a one-to-many case/PO filter. Refresh reads that built snapshot; if source fixtures legitimately change, run **build**, then reopen and refresh the regenerated project. The report is not a self-refreshing ERP integration.

Native report checks exercise JSON metadata, IDs, folder references, declared roles/field bindings and canvas bounds. They are **not** a substitute for the Windows acceptance gate. Template structure uses Microsoft’s [Power BI projects](https://learn.microsoft.com/power-bi/developer/projects/projects-overview) and [PBIR](https://learn.microsoft.com/power-bi/developer/projects/projects-report). Design reference: owned Credit Portfolio Monitoring / SME limit drill paths. Original provided data, website and workbook remain unchanged.

