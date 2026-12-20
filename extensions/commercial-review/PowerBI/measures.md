# Power BI • KPI reference

Open Finance.pbip in Desktop and select Refresh. KPI labels are fixed reference values. Mini charts use the page measures. Tables are independent.

| Table | Measure | Input | DAX |
|---|---|---|---|
| Results | Net sales | Revenue | SUM |
| Results | Contribution | CM | SUM |
| Results | Net income | PAT | SUM |
| Results | Operating cash | CFO | SUM |
| Results | Operating costs | Opex | SUM |
| Results | Interest expense | Interest | SUM |
| Capital | Receivable balance | AR | SELECTEDVALUE |
| Capital | Payable balance | AP | SELECTEDVALUE |
| Capital | Inventory balance | Inv | SELECTEDVALUE |
| Capital | Purchases | Buy | SUM |
| Capital | Goods sold | COGS | SUM |
| Capital | Cash balance | Cash | SELECTEDVALUE |
| Capital | Daily low | MinCash | SELECTEDVALUE |
| Revision | Initial plan | BudgetCFO | SUM |
| Revision | Prior revision | FirstEstimateCFO | SUM |
| Revision | Updated estimate | ReforecastCFO | SUM |
| Revision | Revision variance | ChangeCFO | SUM |
| Revision | Closing liquidity | ReforecastCash | SELECTEDVALUE |
| RevenueBridge | Prior revenue | Prior | SUM |
| RevenueBridge | Quantity effect | Volume | SUM |
| RevenueBridge | Mix effect | Mix | SUM |
| RevenueBridge | Price effect | Price | SUM |
| RevenueBridge | Current revenue | Current | SUM |
| ChannelMix | Channel sales | NetRevenueVND | SUM |
| ChannelMix | Channel cost | CorrectedCOGSVND | SUM |
| ChannelMix | Cost to serve | Fees | SUM |
| ChannelMix | Trade spend | AllocatedTradeSpendVND | SUM |
| ChannelMix | Channel CM | ContributionProfitVND | SUM |
| ChannelMix | Gap to target | Gap25VND | SUM |
| Benchmarks | Average WAPE | Mean3WAPE | SELECTEDVALUE |
| Benchmarks | Seasonal WAPE | Seasonal12WAPE | SELECTEDVALUE |
| Benchmarks | Trend WAPE | Trend12WAPE | SELECTEDVALUE |
| Benchmarks | Average bias | Mean3Bias | SELECTEDVALUE |
| Benchmarks | Seasonal bias | Seasonal12Bias | SELECTEDVALUE |
| Benchmarks | Trend bias | Trend12Bias | SELECTEDVALUE |
| Options | Policy net income | PAT | SELECTEDVALUE |
| Options | Policy operating cash | CFO | SELECTEDVALUE |
| Options | Facility peak | PeakRCF | SELECTEDVALUE |
| Options | Funding gap | Gap | SELECTEDVALUE |
| Options | Breach days | Days | SELECTEDVALUE |
