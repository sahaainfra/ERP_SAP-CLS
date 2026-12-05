# P086 Controls Dashboard

The dashboard at `/controls/dashboard` requires `eng.pcs.view` and company flag `ff.eng.p0404`. Baseline `be399bc3`. Implementation `25f9f542`. The W02 handover, W03 overview floorplan and Part 04.04 records supplied the context. The standalone prompt contract, M-ENG contract and execution guide were unavailable.

## Metric reconciliation

An auditor sees two open exceptions worth ₹2,500 in the two-project fixture. Selecting NORTH leaves one open exception worth ₹1,250. A draft there counts in the weekly series but contributes nothing to current exposure. At 30 days the chart counts one recent draft, while the older pending emergency still counts as open and overdue. The range controls historical activity. Rollout counts apply to the whole company.

Open, value, awaiting-approval, overdue and by-control links carry the selected project. The original register's OPEN definition still includes drafts. Dashboard links have separate filters for the dashboard's open and overdue definitions. Failure counts measure recorded checks. The control-code link leads to related exceptions, which can have a different count. Back restores the project and period.

## Verification

- The production build, typecheck, changed-file lint and UI page inventory passed.
- All 20 service tests passed, including an IAM auditor with one project grant. The failure ranking and project picker exclude the other project's data. The related suites cover approval, escalation, document revisions and import controls.
- Across all three widths, the auditor could enter through the menu and a bookmark. The PM saw zero exposure for an empty company. The unrelated storekeeper was denied; the disabled flag hid the maker's menu entry and blocked direct access. Desktop and phone sign-in with MFA returned to the bookmarked dashboard.
- All 12 route checks passed. A sustained HTTP 503 exhausted automatic retries and displayed a retry action. Manual retry restored the correct figures. The populated main content had zero serious or critical axe WCAG 2.1 A/AA findings at all three widths.
- Chart table values, CSV contents and PNG file signatures were checked. Download uses the shared chart component and its existing export path. An offline cached dashboard identifies its data as previously loaded.
- Controls, documents, engineering and the page crawl passed 16 browser tests with two configured skips. The engineering fixture used the browser server's isolated database.

## Device walkthrough

The captures use the same three synthetic exceptions and one failed control check in an AUD session.

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Original](original/mobile.png) | [Updated](updated/mobile.png) |
| 768 × 1024 | [Original](original/tablet.png) | [Updated](updated/tablet.png) |
| 1280 × 800 | [Original](original/desktop.png) | [Updated](updated/desktop.png) |

## Theme references

Each cell links to the new image and shows the percentage of pixels differing from its tracked SUPADM reference. The project's tolerance is 1%. All nine references were adopted on 2026-12-05 under the request to complete and merge P086. A fresh Chromium run passed all nine comparisons within the 1% tolerance.

| Theme | 360 × 740 | 768 × 1024 | 1280 × 800 |
| --- | --- | --- | --- |
| light | [3.39%](themes/controls-dashboard-light-360.png) | [2.65%](themes/controls-dashboard-light-768.png) | [1.84%](themes/controls-dashboard-light-1280.png) |
| dark | [3.39%](themes/controls-dashboard-dark-360.png) | [2.63%](themes/controls-dashboard-dark-768.png) | [1.84%](themes/controls-dashboard-dark-1280.png) |
| high-contrast | [4.51%](themes/controls-dashboard-high-contrast-360.png) | [3.97%](themes/controls-dashboard-high-contrast-768.png) | [2.34%](themes/controls-dashboard-high-contrast-1280.png) |
