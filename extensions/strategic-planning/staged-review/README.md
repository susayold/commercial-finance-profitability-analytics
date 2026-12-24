# Would staging a positive-NPV shortlist fund it?

**Decision:** Defer both commitments. The existing BASE planning workbook makes Warehouse and D2C an attractive capital shortlist, not a cash release. Its FY27 opening and closing cash are at the VND 1,200m floor in every month (within rounding). Starting either project in January breaches the floor immediately. No incremental facility, vendor credit or changes to the BASE forecast are assumed.

| Alternative | January outlay | July outlay | NPV at January 2027 | First FY27 shortfall | Largest gap before project receipts |
|--|--:|--:|--:|--|--:|
| Defer both; no commitment | 0 | 0 | 0 | None | 0 |
| Commit both in January | 3,100 | 0 | 227.893 | January | 3,100 |
| Warehouse January, D2C July | 1,800 | 1,300 | 223.100 | January | 3,100 |
| D2C January, Warehouse July | 1,300 | 1,800 | 219.776 | January | 3,100 |

VND million; comparisons, not management-approved dates. Each invested alternative totals 3,100 versus the 3,600 ceiling. The two sequences ease the January gap but reach the same gap in July. Deferral means doing nothing within the modeled year, not destroying all future option value.

## Sources and mechanics

Reads the cached values of the existing [Strategy.xlsx](../delivery/Strategy.xlsx), release blob `097441d22159d64a1b2131200abf0e18a532473c`; changed workbook bytes fail closed rather than silently refreshing the study. No cells are written or recalculated.

- `Projects!B6:G7`: time zero and five annual after-tax unlevered cash flows. `Policy!B9/B12`: 12.371% annual WACC and capital ceiling. Every flow, including the first outlay, shifts by six months in a deferred project. `Choice!F11`, `Investment!B6/B10`: the immediate case reproduces the shortlist NPV, spend and original HOLD.
- `Drivers!B4/B27`: cached scenario BASE and floor; `CashFlow!U4:AF4,U25:AF25,U27:AF27`: monthly opening and closing cash in FY27. Each opening matches the prior close. Baseline funding and capex remain exactly as published; add only incremental shortlist cash under the original independence assumption.
- An outlay occurs at the **start** of the selected month. Project receipts arrive at anniversaries, never uniformly within the year or before the cost. Compare cash headroom just after each opening outlay, before and after project receipts at month end. The lower observed checkpoint is **not** an intramonth minimum forecast. Source cash spans 12 months; NPV spans five years, or 5.5 years for a deferred project. No claim of monthly liquidity coverage after FY27.
- No cash headroom is a claim on financing. Even a scenario with cash at all checked dates is not approved. For release: confirm milestone/payment dates and vendor quotations; show incremental funding actually committed, its interest/fees and covenant terms; rebuild monthly downside and full project-life liquidity, and review within-period settlement exposure. Re-run rather than reinterpret this frozen BASE result.

## Reproduce

Python 3.11+ with `openpyxl` (tested 3.1.5). From the repository root:

```sh
python extensions/strategic-planning/staged-review/review.py
python extensions/strategic-planning/staged-review/review.py --monthly
python -m unittest discover -s extensions/strategic-planning/staged-review -v
```

This is an analytical portfolio fixture, not a financing offer or investment recommendation. A normal exit means the review ran and parity held, not permission to spend.
