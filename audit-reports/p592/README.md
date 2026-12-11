# P592 · Cost per m³ by grade

Route `/rmc/cost-report` · Baseline `1a15a8d3` · Implementation `f8eddf90` · Feature flag `ff.rmc.p2003`

The plant manager (PLANTMGR) can read closed plant periods with `rmc.cost.view` and download the grade breakdown with `rmc.cost.export`. The report opens on the latest closed month in the viewer's scope. A plant link opens the corresponding costing period. The report reads `/cost-report` and downloads `/cost-report/export`. Transfer-rate options and approvals belong to sibling routes. The month is a read-only report filter and changes immediately.

| Viewport | Plant-manager fixture | Baseline | Approved result |
|---|---|---|---|
| Desktop 1280 × 800 | Pass | [Before](baseline/desktop.png) | [After](result/desktop.png) |
| Tablet 768 × 1024 | Pass | [Before](baseline/tablet.png) | [After](result/tablet.png) |
| Phone 360 × 740 | Pass | [Before](baseline/mobile.png) | [After](result/mobile.png) |

**CLS approved all three result layouts on 11 December 2026.** The checkout contained the UI V3 form standard and the RMC 20.03 discovery and completion documents. The standalone prompt contract, module contract, execution guide, and a previously approved P592 page/device pair were unavailable. This run used the route brief, repository floorplan and existing costing fixtures.

| Acceptance check | Expected and observed result |
|---|---|
| Monthly reconciliation | The closed M25 fixture produces 10 m³. ₹48,800 material and ₹32,000 conversion give ₹8,080/m³. A transfer rate of ₹8,500/m³ yields ₹420/m³ margin and ₹85,000 revenue. The plant link opens the closed period. |
| Filter and recovery | An invalid five-digit year displays a field error. The summary link focuses the month control. A failed read preserves the selected month and disables export. Retry returns the empty state for January 2001. Clearing the filter restores the latest closed month. |
| CSV | During a held download the action shows progress and is disabled. An interrupted download displays an inline error and can be retried. The CSV uses the displayed month, the existing filename and ten-column contract, and reconciles to the plant and grade figures. |
| Permission and flag | The plant manager has the menu entry and direct route. QA (QCE) is denied both. With the flag off, the route shows its disabled state and the entry disappears. A director (DIR) can view the report without an export action. A regression fixture with two viewable plants exports only the plant within the user's project export grant. |
| Accessibility | Populated and empty report checks cover page overflow, 44 px targets and scoped axe checks at all three sizes. The month and recovery action remain reachable through the role shell. |

All 16 distinct API tests passed. Nine browser scenarios passed, and the six report scenarios passed again with the final export-scope change. The audit log recorded the selected month and one exported row for the populated fixture.

The production build, typecheck, scoped lint and route declaration check passed. The costing, plants and production API suites cover the underlying mix, batch, dispatch, receipt, return, approval and costing calculations. Browser checks use disposable companies on local SQLite databases.

To repeat the browser checks, run `npm run build` and then `npx playwright test -c playwright.rmc.config.js e2e/rmc-costing.spec.js e2e/rmc-plants.spec.js e2e/rmc-route-access.spec.js --grep 'Plant costing|Batching plant and mix|/rmc/cost-report'`. Set `PW_EXE` to use an installed Chromium.
