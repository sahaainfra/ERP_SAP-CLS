# P100 Team Tasks

Route `/tasks/team` requires `tsk.team.view` and company flag `ff.eng.p0408`. The shell gates the route and the menu entry. The server checks the permission again on `GET /api/v1/tsk/dashboard` and limits every figure to the company and to the caller's `tsk.team.view` scope. Templates grant the permission to DIR, PD, PM, CFO, PROCMGR, COMMGR and HRMGR. This change adds no role access and no business effect. The page is read-only and has no approval action.

Baseline `90f7016` (P099 report commit). Implementation `c3153380094e629c4a2f1b648f0399edc66a1307`.

| Chromium viewport | Baseline | Updated | Result |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) | Pass |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) | Pass |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) | Pass |

## Changes

- **Date boundaries (server, `dashboard` in `src/server/modules/eng/tasks.js`).** "Today" and the due dates are India dates. But "Closed in 30 days" and the eight week buckets started each day at 00:00 UTC, which is 05:30 India time. A task closed in the first 5½ hours of the 30th day back was left out, and a task made in the first 5½ hours of a week went into the previous week. Both now start at 00:00 IST. The 30-day cut-off is passed as a parameter instead of being written into the SQL. The response shape is unchanged.
- **Drill-down.** The Open and Overdue tiles linked to `/tasks`, which shows the viewer's own tasks, not the team's, so the list never matched the number. Open, Overdue and Blocked now carry a "See these tasks" link. It opens My Tasks on the team view with the same filter (not finished; not finished and overdue; blocked), through the history state My Tasks already restores. My Tasks has no project filter, so with a project chosen the tiles stay plain figures rather than open a list that would not match. Escalated, Waiting to be verified and Closed in 30 days have no matching My Tasks filter and stay plain figures.
- **Report scope and date.** A line under the filter states "Figures as of 05-Dec-2026, India time" and either "All your projects" or "Project: Ring Road".
- **Export headings.** The workload chart's CSV labelled the stacked "open but not late" values as "Open", which disagreed with the table's Open column. The series is now "Open, not overdue". A note explains that a task given to two people counts for each, so the per-person open counts can add up to more than the Open tile. When the server's 50-person limit is reached, the note says so.
- **Trend readability.** The trend's week labels ran together, because full dates were cut at 10 characters and overlapped. They are now short ("29-Nov"), and the title carries the full range ("…each week, 11-Oct-2026 to 05-Dec-2026").
- **Accessibility.** The workload table has a caption and column headers with scope, and the overdue list has a labelled heading. Every button, link and "View as table" control is 44 CSS pixels at every width.
- **Shared code (one reviewed diff).**
  - `navigateTo` accepts an optional history `state`.
  - My Tasks' default filters moved to `tasks-common.js` as `TASK_FILTERS` (same values), with `teamListState`, so both pages share one shape.

## Acceptance results

The data is synthetic. Synthetic PM `p100-pm` (role PM) gave seven tasks in company P100:
- T1: SE, 3 days late, high, Ring Road, escalated to level 1, made at 00:30 IST six days ago
- T2: SE, due in 2 days, Ring Road
- T3: QS, 1 day late, urgent, River Bridge, blocked
- T4: SE and QS, due in 5 days
- T5: QS, done and waiting for verification
- T6: SE, closed today
- T7: SE, made 40 days ago and closed at 00:30 IST on the 30th day back

Company P100X holds one late task.

- **Totals.** Open 4, Overdue 2, Blocked 1, Escalated 1, Waiting to be verified 1, Closed in 30 days 2. The baseline showed 1 for Closed in 30 days, because it dropped T7. The overdue list holds T1 (level 1) and T3, not the other company's task. SE has 3 open, QS has 2; the note explains why they sum to 5.
- **Exports.**
  - The workload CSV reads `"Open, not overdue",Overdue`, with QS 1,1 and SE 2,1, matching the table.
  - The trend CSV has 8 weeks. The current week reads 6 made and 1 closed: T1 is in it, where the baseline put it in the previous week. The earlier weeks hold exactly T7's creation and its closure.
  - The chart PNG exports are unchanged.
- **Project scope.** Choosing Ring Road gave Open 2, Overdue 1, Blocked 0 and no QS row. The scope line named the project and the tiles offered no list. "All my projects" restored the totals.
- **Drill-down.** The Overdue link opened the team view with 2 rows, Blocked with 1 (Bearing levels), Open with 4. Back returned to the report.
- **Limited connectivity.** With the dashboard request aborted, "The figures could not be loaded" appeared, and Retry recovered the figures.
- **No data.** A company with no tasks showed "No open tasks in your team", Open 0 and "Nothing is overdue."
- **Denied.** EMP and SE were each shown the missing permission `tsk.team.view` with no figures. They got 403 from the API, and their menus had no Team Tasks entry. The PM's menu entry opened the report. With the company flag disabled, the direct link was gated and the entry was gone.
- **Viewports.** At 1280, 768 and 360 wide: no horizontal overflow, every button and link at least 44 px, and zero serious or critical axe violations under WCAG 2 and 2.1 A/AA. On the phone the table becomes cards and the filter stays above the results.

## Sources and pending items

The brief, the part 04.08 completion notes, `docs/erp/UI_V3_PAGE_AUDIT.md` and the Report floorplan defaults supplied the criteria. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual score: pending, because no page-and-device reference has been approved.

For the module owner, as separate acceptance plans:
- A project filter in My Tasks, so tiles can drill down with a project chosen.
- Drill-down filters for escalated, waiting-for-verification and recently closed tasks.
- The department filter the dashboard API already accepts, which the page does not offer.
- A server-side export of the report, with an audit entry. Today's exports are the charts' client-side CSV and PNG.

## Verification

- The production build, TypeScript, ESLint on `src/client/modules/eng`, the shared UI file, the server module and the changed files, and the Git whitespace check passed.
- 31 selected unit, API, i18n and route-permission tests passed, including `tests/tasks.test.js`, which covers the team dashboard and who may see it.
- Chromium ran `e2e/tasks.spec.js`, `e2e/documents.spec.js` and `e2e/engg.spec.js` together: 19 passed, and 4 mobile repeats were skipped (the P097 to P100 scenarios cover the three viewports themselves). The P100 baseline capture mode still passes on the new build.
- One test failed: the engg "AC-01 T-01 T-02" document comparison case (`cmp-file-right` not shown). It fails intermittently when run alone too (1 of 2 projects on one of two reruns). It also failed during P098, before this change, and it does not use this route.
- `tests/design-literals.test.js` adds nothing from `TeamTasks.css`. It still fails on the same six sibling stylesheets recorded in P098.
