# VietNova FP&A recruiter guide: public files without sign-in

For a quick review of this **fictional FMCG case**, start with either public file:

| Public file | What it shows |
|---|---|
| [One-page FP&A case summary (PDF)](https://raw.githubusercontent.com/susayold/commercial-finance-profitability-analytics/758b507dccbf8acefab23fcc871df3285329f156/output/pdf/VNFINANCE_FPA_CASE_SUMMARY_ONE_PAGE.pdf) | A dated September 2, 2026 summary of the simulated FY2025 case: profitability, cash conversion and the downside scenario. The QA counts on that page are historical. |
| [Controlled Excel workbook v1.2.0 (XLSX, 12 sheets)](https://raw.githubusercontent.com/susayold/commercial-finance-profitability-analytics/ebb76ace2a320fe375f9f321972cb7465f475903/site/public/downloads/VietNova_FPA_Commercial_Finance_Excel_Model_v1.2.0.xlsx) | The version frozen for recruiter use on September 10, 2026. For a short walkthrough, open `01_Assumptions`, `03_PnL_Variance`, `06_Scenario`, and `09_Controls`. |

The public `/excel/` route at the reviewed main commit shows a **different** six-workbook library. The public preview page labels the flagship as 25 sheets and Management Reporting & MBR as 17 sheets. These are the sheet counts shown by the site, not independently verified workbook contents. In the signed-out check, both download buttons redirected to a sign-in page; the embedded preview contents were not inspected. The two pinned files above work without signing in. The older Recruiter Start description of a 12-sheet Office viewer applies to the frozen workbook, not to the live library.

## Evidence boundary

VietNova is simulated. EBITDA is a management proxy, and the rolling-origin forecast test uses simulated history. Live forecast accuracy remains unverified and requires an actual forecast frozen before close plus the later actuals. None of these files evidences employer impact, live ERP access or statutory-close ownership.

## Reviewer notes (no website change)

- **Version:** The [FY2025 controlled finance tag](https://github.com/susayold/commercial-finance-profitability-analytics/tree/758b507dccbf8acefab23fcc871df3285329f156) is `fpa-portfolio-v1.1.1`. The [v1.2.0 capability freeze](https://github.com/susayold/commercial-finance-profitability-analytics/blob/3b00397fa4934dc178a35248916bc982eb8f7379/reports/RECRUITER_CAPABILITY_FREEZE_V1.2.0_2026-09-10.md) covers the additive recruiter layer. The six-workbook interface, checked on [current main](https://github.com/susayold/commercial-finance-profitability-analytics/tree/ebb76ace2a320fe375f9f321972cb7465f475903), is not a substitute for either frozen evidence file.
- **File identity:** The public XLSX was 56,805 bytes, SHA-256 `f37f38bc42500868e0af90e36d71312e29c85502cb0e62d453b4d05a906f8474`. The public PDF was 6,054 bytes, one A4 page, SHA-256 `837024c9e4809a8acfca897af3d8b3b2de7803484adc979df0c931858ba9d52d`. Its bytes match current main and the controlled finance tag.
- **Keyboard finding:** On the current page, Enter on another model card updates the active workbook and scrolls to the top, but focus stays on the selected card outside the viewport. Reproduced at 1,400 and 390 px. The public fallback files above were successfully downloaded by keyboard on a local preview serving the exact public bytes.
- **Acceptance for a separately authorized website change:** Clearly label the current library as potentially requiring sign-in, and surface the two public downloads as historical alternatives. Test selecting a model by keyboard on desktop and mobile: place focus on its visible active heading, make the new model clear, and let Tab reach the first available action. Do not change access permissions, the model files, the historical summary, or the release records.

For the separate NovaBite work sample, see [review boundaries](fpa-review-boundaries.md#novabite-archival-snapshot-vs-unmerged-draft).

This guide is separate reviewer material. It does not modify the existing Recruiter Start page, the published website, or a release.
