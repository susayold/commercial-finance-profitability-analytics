# VietNova Power BI archive migration | decision note

Do not overwrite or reclassify the archived Power BI package. The v1.1.1 recruiter release deliberately excludes Power BI. Draft PR #1 holds a separate FY27 simulation; it is not the source for FY2023–25 operating-actual comparisons. Make a separate migration branch and require native Windows acceptance before promotion.

## Verified on draft be0a3ce481fe020c6f6114aa82eb070409a4f172

- Compared Git blob hashes for 67 final TMDL, generator and CSV inputs against a local mirror. All matched. All 30 source hashes in the archived manifest use CRLF bytes; Git stores LF for the files, but normalizing back to CRLF exactly matches every declared hash. Keep canonical bytes/document the newline transform, rather than claiming drift or re-signing the data.
- Of 34 archive relationships, 33 point the default To-one endpoint at duplicate facts; e.g. Sales.MonthStart has 36 distinct dates across 2,160 rows. Testing reversed endpoints purely in memory produced unique/populated dimension lookup keys, matching endpoint types and zero orphan fact keys for all 34. This is a static migration proof, not a native refresh.
- Eight month sort clauses target an absent same-table DateKey; 48 columns marked as keys have duplicates. The month-start table has 36 dates across a 1,066-day span; prior-year DAX uses DATEADD date-column syntax. Avoid assuming a sparse dimension passes a day-level-contiguity requirement.
- FY25 controlled synthetic Sales has 720 distinct invoice lines; FY25 approved BUDGET/FY_BASE has 720 distinct month × channel × SKU keys. Relabeling one budget SKU within month and channel preserved all budget sums but yielded one missing and one duplicate key. Period-total checks alone are insufficient.

## Safe repair architecture

1. Keep the archived report, PBIT/PBIP, signed source controls and active non-BI site intact. Isolate migration artifacts on a draft branch. Do not mix any FY27 simulation, public peers or originally excluded workbooks into the FY25 actual/budget subject. Keep data labels visibly synthetic.
2. Build an ID-level, immutable actuals input and a versioned budget contract. Compare month × channel × SKU after aggregation using a full outer tie and explicit absent-side/legitimate-zero distinctions. Block publication for missing, duplicate or orphan/blank keys. Use fact foreign key From, unique dimension To and single-direction filtering. Remove invalid keys and local sort declarations; do not patch only relationship text and claim the job finished.
3. If staying monthly, use a true month counter and prior comparable-month keys; otherwise make the date dimension daily and contiguous before keeping date-column DATEADD. For stock measures use ending balance at the selected month, including quarter/year; never sum month-end stocks. Rebuild ratios from numerator and denominator. Keep forecast versions, evidence/approval, historical OOS and live accuracy separate.
4. Verify real Windows Desktop clean open, refresh, time-selection, present zero vs absent, copy reproducibility and case-specific values before external delivery. Archive compatibility and updated visual proof are independent.

Run: python -B audit_archive.py --repo /path/to/exact/vietnova-worktree

References: [TOM relationship direction](https://learn.microsoft.com/analysis-services/tom/tom-pbi-datasets), [Power BI Desktop date tables](https://learn.microsoft.com/power-bi/transform-model/desktop-date-tables), [DAX DATEADD](https://learn.microsoft.com/dax/dateadd-function-dax).

