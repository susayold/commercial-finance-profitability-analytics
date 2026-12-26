# NovaBite native Desktop evidence — blank template

**Do not mark PASS before observing the run.** This record is synthetic training evidence. Nothing here authorizes payment or changes the archived report or the RQ-05 state.

## Identity and runtime

- Source code commit / branch (exact):
- Excel edition and build (File → Account → About Excel):
- Excel calculation mode and full rebuild observed:
- Power BI Desktop version (Help → About):
- Python and openpyxl version:
- Local evidence storage locator (no secret or raw attestation key):
- Tester / reviewer:
- UTC run start/end:
- Separately verified manifest digest and locator:
- Relationship 1:* single direction observed in native model:
- Dataset/model is separate candidate, not archived report:

## Positive stage and Excel-negative evidence

Record actual figures separately from expected figures. Include screenshots of Gate & Signoff, or equivalent native logs/screenshots, and preserve distinct workbook copies.

| Cut | Expected inventory / price / true-up | Expected gate / OPEN rows | Actual (all measurements) | Workbook SHA-256 / receipt SHA-256 / adapter SHA-256 | Excel proof locator | Power BI successful refresh timestamp / visual proof locator | Status (PASS/FAIL/NOT RUN) |
|---|---|---|---|---|---|---|---|
| 01-baseline | 2950 / 26100 / -350 | REVIEW / none | | | | | NOT RUN |
| 02-stale | 2800 / 25950 / -500 | HOLD / 5,6,7,9,11 | | | | | NOT RUN |
| 03-reattested | 2800 / 25950 / -500 | REVIEW / none | | | | | NOT RUN |
| 04-linked-key | 2950 / 26100 / -350 | HOLD / 5 | | | | | NOT RUN |

For each positive candidate import, record **exactly 1 header and 7 detail rows**, expected receipt ID, same ID on every detail line, and **payment_authorized=false**. For linked key, record the Excel formula bar and the status; a matching string is not a literal. Note any differences in numbers, status, key changes or source revision.

## Negative import evidence

| Test | Expected | Actual / proof locator | Status (PASS/FAIL/NOT RUN) |
|---|---|---|---|
| Python imports stale receipt under baseline SHA | Source receipt SHA-256 mismatch; no output | | NOT RUN |
| Python imports chosen source after trailing byte change under frozen SHA | Source receipt SHA-256 mismatch; no output | | NOT RUN |
| Changed projection bytes; unchanged receipt ID | Verifier rejects the adapter SHA-256 before Desktop refresh | | NOT RUN |
| Existing export folder | Refused; previous output unchanged | | NOT RUN |
| Power Query selects stale adapter with baseline expected receipt ID | Identity error; stale cached display does not count | | NOT RUN |
| Power Query selection restored to correct stale pair | Successful refresh; 25,950 / −500 and HOLD; exact five OPEN rows | | NOT RUN |

Final outcome (PASS/FAIL/NOT RUN, native checks only):
Unresolved deviations or prerequisites:
