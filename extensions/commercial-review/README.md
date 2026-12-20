# VietNova • FY2026 planning extension

## Rolling forecast · Excel Desktop

[Excel](rolling-forecast.xlsx) · [PDF](rolling-forecast.pdf) · [Phương pháp và tài liệu](forecast-method.md) · [Kiểm thử](rolling-tests.csv)

Đổi ngày chốt tại Review C9 để dịch cửa sổ 13 tuần. Tại Sales và Horizon, so sánh 4 phương pháp dự báo doanh thu trước 1, 3 và 6 tháng. Tại Series, thay điều chỉnh của Sales trong I45:I56. Dữ liệu mô phỏng, nguồn và giới hạn nằm trong tài liệu phương pháp.


[Excel model](VietNova-FPandA.xlsx) · [PDF](dashboard.pdf) · [Planning memo](decision-03.pdf) · [Power BI](PowerBI/Finance.pbip) · [Interactive channel review](index.html)

Open Drivers C5 and change BASE to PROMO. Additional Marketplace demand does not offset the margin loss on existing units. Inspect [the 48 price-volume tests](price-sensitivity.csv) and [channel model](channel-economics.xlsx). Select COMBINED to see the financing gap under late receipts and higher purchases. Four KPI sparklines track monthly trends on Board.

The FY2025 [OPEX bridge](opex-bridge.xlsx) reconciles a VND 496.179349m difference in simulated records. [Earlier display differences](exceptions.csv) are retained. [11 scenarios × 12 months × 8 metrics](excel-tieout.csv) were reconciled with the planning engine. Numbers are simulated. This optional extension sits outside the frozen FY2025 release. Gate A remains open.

Download the complete PowerBI directory and refresh in Power BI Desktop. Seven pages use embedded snapshots. Run build.py in this checkout to rebuild the interactive HTML only.

## Working capital and S&OP

[Sales decision](sales-note.md) · [S&OP minutes](sop-minutes.md) · [Policy boundaries](operating-boundaries.csv)

Use the operating test separately from the integrated plan. The 52-week replay covers 15 product-family and channel pairs. The adjusted sales plan is evaluated against a seasonal benchmark and a simulated sales forecast at 177 historical origins. The late-delivery case retains the original ordering rule to isolate the effect of the delay.

![Board with KPI sparklines](preview.png)
