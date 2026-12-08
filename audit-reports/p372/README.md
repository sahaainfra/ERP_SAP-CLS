# P372 Gantt

The registered route is `/plan/gantt`, permission `plan.schedule.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1301`, `ff.fixes.pack28`, `ff.plan.pack20`, `ff.plan.pack29`. Floorplan Form (audit: Migrated, partly). Source `src/client/modules/plan/GanttPage.jsx`.

Roles: The planner edits the programme by dragging, linking and editing activities; the site engineer reads it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p372-before-1280.png) | [After](p372-after-1280.png) |
| Tablet 768 × 1024 | [Before](p372-before-768.png) | [After](p372-after-768.png) |
| Phone 360 × 740 | [Before](p372-before-360.png) | [After](p372-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: zoom, filter, search and the chosen activity lost on reload; on a phone only the drawn chart (no table to read); the chart's rows marked as grid rows with no grid (axe: aria-required-parent and -children); new activities, edits and links sent with no check; unlink and delete on one click; two edits racing; print and histogram buttons that navigated.

## Hooks and services traced

- `GET /plan/schedules/{id}/gantt`.
- `POST /plan/schedules/{id}/gantt/check`.
- `POST /plan/schedules/{id}/gantt/edits` (with the version read).
- `POST /plan/schedules/{id}/gantt/undo`.

## Changes (no role or business effect)

- Zoom, filter, search, the activity and the view in the address (`view=chart|table`, the table by default at 700 px and under).
- A table view (`pgt-table-view`) with the code as the row header, the WBS rows and a select per activity; the drawn chart's rows no longer claim grid roles (the selected one is `aria-current`).
- The new activity (`checkGanttActivity`), edit and link (`checkGanttLink`) checked before sending (`pgt-add-error`, `pgt-edit-error`, `pgt-link-error`); one edit at a time; unlink and delete asked first.
- Print and histogram links; the legend and chart through classes; edits listed in India time (`pgt-asof`); 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-212)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's chart | PLAN | on | India time | Pass |
| Table view in the address | PLAN | on | Kept on reload, row headers | Pass |
| New activity with no name | PLAN | on | Summary; nothing sent | Pass |
| Read only | SE | on | Read-only notice, no edits | Pass |
| Restricted role | BD | on | No access, names `plan.schedule.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P373.
