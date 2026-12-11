# P565–P567 environmental reporting

Baseline `fc587250e88f47a36959bc3361b6b125763c76cd`. Implementation `0b410ca8064de1c6c0f17abdd1d1ed723ac398ef`. All three routes use `ff.hse.p1905`. The captures use synthetic records and the existing CLS shell.

| Route | Permission | Expected result and browser coverage |
| --- | --- | --- |
| P565 · `/hse/esg` | `hse.esg.view` | HSEE selects the project and March 2025. The water link opens one reading of 12.345 kL and the waste link opens one entry of 4.567 kg. Back restores the project. An empty project shows 0 kL and an undefined diversion percentage. Reversing the period hides the totals and prompts correction. The PM dashboard screenshot shows the emissions and monitoring fixture. |
| P566 · `/hse/esg-entry` | `hse.esg.record` | HSEE retries a failed options request, enters zero, corrects a negative metric, saves and pulls readings. A failed bulk submission leaves the ledger unchanged. PM receives the denied state. |
| P567 · `/hse/waste` | `hse.esg.view` | HSEE opens the second page of 26 wood entries, returns to it with Back, and saves a view on desktop. The form requires a hazardous manifest. Losing the response to a successful save and retrying increases the register by exactly one row. PM can read the register. Only recording roles see the entry form. |

The browser tests check HSEE menu entries, direct links, CSUP denial and the disabled company flag for all three routes. On phone they exercise filter-sheet focus and Escape. Both registers use the shared list controls. Neither has a row detail route or a registered list export. The separate carbon report handles the emissions drilldown and its own CSV and PDF outputs.

## Verification

The node service suite covers ESG, camp, safety, incidents and permits. Browser scenarios cover ESG and camp workflows plus the register regressions. Chromium viewports are 1280 × 800, 768 × 1024 and 360 × 740. Captures show full pages, so their image heights can exceed the viewport.

| Route and capture role | Desktop | Tablet | Phone |
| --- | --- | --- | --- |
| Dashboard · PM | [before](desktop-dashboard-before.png) / [after](desktop-dashboard-after.png) | [before](tablet-dashboard-before.png) / [after](tablet-dashboard-after.png) | [before](mobile-dashboard-before.png) / [after](mobile-dashboard-after.png) |
| Monthly entry · HSEE | [before](desktop-entry-before.png) / [after](desktop-entry-after.png) | [before](tablet-entry-before.png) / [after](tablet-entry-after.png) | [before](mobile-entry-before.png) / [after](mobile-entry-after.png) |
| Waste · HSEE | [before](desktop-waste-before.png) / [after](desktop-waste-after.png) | [before](tablet-waste-before.png) / [after](tablet-waste-after.png) | [before](mobile-waste-before.png) / [after](mobile-waste-after.png) |

All 37 service tests and all 12 post-change browser scenarios passed. The baseline ESG scenario passed at all three sizes. The production build, TypeScript check and targeted ESLint check passed. The first browser run exposed rounding of three-decimal readings in both table and card layouts. The corrected browser assertions verify the displayed precision.

Visual approval is pending the HSE module owner. No approved page-and-device reference or named prompt/module contract was available for this batch. The captures document the result against the existing CLS overview and list layouts.
