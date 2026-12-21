# VietNova FY2027: management walkthrough

[Open the editable workbook](../site/public/downloads/VietNova_FPA_Excel_v2.xlsx) · [Workbook guide and tests](VIETNOVA_FPA_EXCEL_V2.md)

**Decision:** Review channel economics before raising the sales plan. The saved Base outlook is **VND 53.54m ahead of budget on net sales but VND 15.40m behind on management EBITDA**. This is a simulation: Jan–Mar are simulated actuals and Apr–Dec are the selected forecast. Amounts below are in VND millions.

## 1. Explain the earnings miss

| FY2027 | Budget | Base outlook | Signed variance |
|---|---:|---:|---:|
| Net sales | 1,024.06 | 1,077.60 | +53.54 |
| Adjusted COGS | 683.16 | 731.51 | −48.36 |
| Variable channel costs | 160.66 | 181.74 | −21.08 |
| Contribution | 180.25 | 164.35 | −15.90 |
| OPEX | 65.60 | 65.10 | +0.50 |
| Management EBITDA | 114.65 | 99.25 | −15.40 |

Higher expenses are shown as negative effects on earnings. Variances use unrounded values. Start at `CFO View!H10:J12`; trace costs to `Commercial!D11:O16` and OPEX to `Finance!D14:O14` versus `Finance Input!D10:O10`.

- **Sales bridge:** +71.701 volume, −6.145 mix, +16.382 gross price, +16.800 added B / Marketplace and −24.000 missing B / Retail gross sales versus the January plan, −14.563 discounts, and −6.636 returns = **+53.539** net sales. Sum the reconciled monthly driver rows in `Commercial!D40:O48`. This is variance attribution, not evidence of pricing elasticity or stockouts.
- **Costs absorbed the upside:** Of the −48.355 COGS effect, −39.132 came from matched quantity and −10.993 from matched unit cost, offset in part by +4.500 from assortment, with −2.730 from adjustments. Channel fees, trade spend and fulfilment cost effects were −8.878, −4.725 and −7.479 (`Commercial!D49:O57`).
- **First commercial review:** A / Marketplace delivered **+17.17** net sales but **−9.73** contribution versus budget: its COGS rose 18.70 and variable channel costs rose 8.20 (`Commercial!D134:O157`). B / Retail had the largest adverse contribution variance, **−10.22**, including **−5.92** in January (`Commercial!D197:O197` versus `D213:O213`). **Owner: Commercial Finance and channel leads.** Tie billed volumes, unit costs, channel fee/fulfilment terms and discount/returns records to the model before recommending expansion or attributing the Retail gap.

**A / Marketplace before expansion.** The FY2027 Base outlook has **5,689 modeled sales units** versus **5,196 budgeted** (+9.5%), but average contribution falls from **VND 2,599 to VND 664 per unit** (total contribution divided by total modeled sales units: `Commercial!D141:O141` / `D121:O121` for outlook and `D157:O157` / `D143:O143` for budget). The bridge assigns **+VND 1.281m** to additional units at budget contribution per unit and **−VND 11.010m** to lower average contribution per unit at outlook volume, tying to **−VND 9.729m**. Before approving more volume, have Commercial Finance and the channel lead validate net sales, COGS and channel charges per unit against the underlying records; this attribution combines Jan–Mar simulated actuals with Apr–Dec forecast and does not estimate incremental margin or establish cause.

**B / Retail before changing price.** January records **0 simulated actual units versus 300 budgeted** (`Sales Input!E11/O11`), accounting for **VND 5.921m** of the full-year contribution shortfall (about 58%). In February–December, **3,316 versus 3,597** units explain **−VND 5.546m** at budget contribution per unit; a higher average contribution per unit (**VND 20,112 versus VND 19,737**) offsets **+VND 1.243m**, leaving **−VND 4.303m** (`Commercial!E177:O177/E199:O199` for units; `E197:O197/E213:O213` for contribution). Retail Sales Operations should reconcile the January zero to order and availability records before reforecasting volume; the workbook mixes simulated actuals and forecast and does not prove stockouts, channel substitution or a need for discounts.

**Check cash conversion before spending a margin uplift.** In the April Base forecast (three months closed), raising the gross price multiplier (`Control!G16`, 1.00→1.05) adds **4.330 net sales**: **4.889** more gross sales less **0.446** more discounts and **0.113** more returns, with deduction rates unchanged. Management EBITDA rises **3.883** whether April DSO is 28 or 38 days. At 38 days (`Finance Input!G17`), cash before financing is **16.573 lower than saved Base**: **+4.330** net sales, less **19.679** more closing trade receivables, **0.447** channel costs and **0.777** modeled cash tax (`Finance!G10/G12/G15/G21/G41/G53`). In a separate May replay with price unchanged and April DSO fixed at 42, raising Base DIO (`Finance Input!H21`, 25→30) adds **9.797** inventory and **8.217** payables; May operating cash falls **1.580** with no EBITDA change (`Finance!H15/H23/H54/H72`). Do not add or annualize these simulated effects: Commercial Finance checks price, discounts and return credits for the margin decision; Treasury and operating owners check collections, stock and supplier-payment timing before committing cash.

## 2. Make two treasury decisions, not one

The saved Base reaches the **12.00** June cash floor only after a **4.35** draw; pre-draw cash is **7.65** (`Finance!I41`, `I43`, `I45:I47`).

Use a copy with `Control!C5 = Base`, `C6 = 3`. Set `Finance Input!G17 = 42` (April DSO) and `H21 = 30` (May DIO). Replay the cap pairs separately; change the case inputs, not the selected-limit formulas.

| Replay: June / July cap (`Finance Input!I49/J49`) | What the model shows | Decision, owner and evidence |
|---|---|---|
| **10 / 22** | June draws **10.00**; ending cash **9.16**, **2.84** below the floor (`Finance!I43`, `I45:I47`). | **Treasury / Cash Operations:** confirm drawable funds or a cash-timing action. Verify cash balances, collections/payment dates and actual draw capacity/timing before relying on the floor. |
| **22 / 10** | June reaches the floor after a **12.84** draw; July opens at **12.84** against cap **10.00**. Excess is **2.84**; July funded cash is withheld (`Finance!I43`, `I71`, `J37`, `J45`; `CFO View!M16`, `O47`). | **Treasury / Facility Owner:** confirm the effective limit and agree a response. Verify the signed facility terms, limit effective date and debt roll-forward; require separate approval for any action. |

The matching **2.84** amounts answer different questions and must not be added. The workbook does not auto-repay or decide a contractual remedy. Reset **G17/H21/I49/J49 to 28/25/22/22** to return to the saved plan.
