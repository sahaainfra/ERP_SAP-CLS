# P101 Department Responsibility Matrix

The Administration menu and direct route `/admin/task-routing` require `tsk.routing.view` and the company flag `ff.eng.p0408`. The matrix displays active topics, departments, roles, fallback users, priorities, deadlines, evidence and verification requirements, and effective dates. HR managers with edit permission propose a batch. A system administrator or director approves it through the workflow. A proposal does not immediately change the matrix in force.

## Form and verification

The form reads the company's matrix from `GET /api/v1/tsk/routing` and submits the complete set of topic rows and a reason to `POST /api/v1/tsk/routing/changes`. The draft belongs to the current company and signed-in identity. A refreshed read can update the in-force table while edits remain in the form. An unchanged retry carries the original idempotency key. Editing the payload generates a fresh key. Server field errors remain associated with their controls. The route has no spreadsheet import, export or print action.

The baseline is `6bc3045b`. The 04.08 discovery record, server validator, migration and W03 Form reference supplied the contract. The standalone prompt contract, module contract and execution guide were unavailable in the workspace.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Phone 360 × 740 | [Before](original/mobile.png) | [After](updated/mobile.png) |
| Tablet 768 × 1024 | [Before](original/tablet.png) | [After](updated/tablet.png) |
| Desktop 1280 × 800 | [Before](original/desktop.png) | [After](updated/desktop.png) |

Screenshots show the HR manager preparing a synthetic safety topic with the flag enabled. The form actions remain in document flow. Owner visual approval is pending.

## Results

Implementation `b47e78cf`. The production build, TypeScript, changed-file ESLint and all 43 service tests passed. The document, engineering and exact-route crawl passed 13 browser checks with one configured skip.

All nine focused browser checks passed. At each viewport, HR reached the form from the menu, an empty matrix disabled submission, and invalid input focused the required topic code. Two immediate submissions made one request. A simulated 503 retained the draft, and a retry with the same key created one pending batch. A SYSADM approval activated the topic. An unrelated employee saw the permission state and had no menu entry. Disabling the flag blocked direct access. The populated draft fit each viewport with no serious or critical axe findings.

The reconnect regression passed on all three devices. A new department arrived on refresh while the entered topic remained intact. The first test attempted a window-focus refresh, which the application disables. The final test uses the existing reconnect behavior once the cached response becomes stale.
