# VietNova 2.0 | 25 modules and a five-year capital plan

## Reviewed edition · 24 Dec 2026

Warehouse and D2C lead on NPV. Paying VND 3,100m upfront before project receipts breaches the cash floor without new funding. Defer commitment.

[Monthly staging review: defer or stagger Warehouse and D2C](staged-review/README.md) · 4 alternatives, source-linked cash checkpoints, pinned workbook & reproducible checks. Prior [Excel scenario review](delivery/Strategy.review.csv) also recorded `Choice!I11 = HOLD` for DOWNSIDE; no monthly downside cash schedule is inferred from that single decision.

**Try it** · Drivers B4 → DOWNSIDE → Investment B10

[Updated workbook and Power BI](Strategy-review.zip) · [Desktop checks](delivery/verified-desktop.csv) · [Excel tests](delivery/Strategy.review.csv)

Check InputAudit before using the results. A failed sync leaves the prior snapshot visible. The original test inputs and desktop.csv remain for comparison.

[Download Excel and Power BI together](Strategy-review.zip) · [Review PDF](delivery/Strategy.pdf) · [Excel](delivery/Strategy.xlsx) · [PBIP](delivery/PowerBI/Finance.pbip)

![Executive review](delivery/Strategy.png)

## Quyết định trong kịch bản cơ sở

Chọn kho và D2C để thẩm định tiếp. Tổng vốn 3.100 triệu đồng trên hạn mức 3.600, NPV cộng gộp 227,9 triệu. Không tự cộng lợi ích vào dự báo khi chưa có phê duyệt. Dòng tiền cuối FY27 chỉ vừa chạm mức sàn. Kiểm tra đáy tiền mặt theo tháng trước khi ký.

FY25 EBITDA đạt 3.541 triệu, thấp hơn kế hoạch dựng lại 564,7 triệu. Giá bán ròng gây bất lợi 2.831,7 triệu, một phần được bù bởi chi phí đơn vị. Chưa có nhật ký giá mua để quy nguyên nhân cho lạm phát nguyên liệu.

## Review path

1. Open Operations for the original fifteen modules. All 8,963 numeric baseline cells matched the archived workbook within 0.000001. Drivers B4 feeds the five-year model. The original [15-page operational report](../integrated-planning/) remains a separate release. The nine-page strategy report reads this release only.
2. Follow Growth, Channels, Centres and Packages into Outlook for FY27–31. FY26 is a comparator. Annual close balances use a 365-day convention, cash sweeps are constrained by leverage, and the FY28 operating budget supersedes top-down assumptions. Annual free cash on the board uses CFO less investment. Returns calculates unlevered cash separately from NOPAT less net reinvestment.
3. Challenge the capital ceiling in Policy. Appraisal discounts five annual flows. Choice enumerates the eight combinations and includes holding cash. Additivity assumes independent projects. Future returns and financing rates are hypotheses.
4. Read MBR and trace gross profit in Economics and EBITDA in Bridge. Accounts and Products use FY25 ledger allocations by net sales within month and channel. Effective FY25 fee and delivery rates fill missing budget lines. Budget payroll and overhead use departmental actual weights.

VietNova is fictional. Internal CSVs and the archived workbook are case inputs. This extension carries forward their evidence boundaries. No issuer operating results are implied.

## Local review

Extract the entire ZIP to a short writable path on Windows. Open **Strategy.xlsx** in Excel Desktop. The first tab shows the decision, Guide explains the assumptions and gold cells are planning inputs. Keep sheet names, keys and row order fixed.

Run **Start-Planning.cmd** once per session with Power BI Desktop and Windows PowerShell available. Keep the minimized watcher running and save the workbook. Wait for SYNC OK in Planning-sync.log and switch pages if a visual remains cached. The script recalculates a temporary copy and updates the local model. Opening the PBIP alone uses the packaged snapshot. Changes are local to the session. No Python or hosted refresh is needed. Keep a clean copy of the package.

## Verification

34 worksheets · 9 report pages · 36 miniature KPI charts · 593 numeric comparisons in Power BI Desktop. [Excel controls and shocks](delivery/Strategy.test.json) · [DAX checks](delivery/checks.json) · [Desktop results](delivery/desktop.csv) · [Cell map](delivery/mapping.json) · [Source fingerprints](sources.csv).

The Desktop run validates the local engine, workbook synchronization and DAX results. Automated schema and geometry checks cover report definitions. Pixel appearance in Power BI is outside these tests.
