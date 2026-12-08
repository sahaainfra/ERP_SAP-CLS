# P383 Delay Summary

The registered route is `/plan/delay-summary`, permission `plan.delay.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1305`. Floorplan Overview / Exception (audit: Migrated). Source `src/client/modules/plan/DelaySummaryPage.jsx`.

Roles: The planner, project controls and managers read where the delay days come from; the commercial manager uses it for extension claims.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p383-before-1280.png) | [After](p383-after-1280.png) |
| Tablet 768 × 1024 | [Before](p383-before-768.png) | [After](p383-after-768.png) |
| Phone 360 × 740 | [Before](p383-before-360.png) | [After](p383-after-360.png) |

Baseline at `84051265` as PLAN (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project, status, window and drill-down lost on reload; a window ending before it starts sent; the chart drawn with inline widths and no words; the matrix without row headers and its cells clickable spans; exports failing silently.

## Hooks and services traced

- `GET /plan/delays/summary?projectId=&status=&from=&to=`.
- `GET /plan/delays/summary?…&cause=&responsibility=` (drill-down).
- `GET /plan/delays/summary/export?format=` (through `fetchPlanFile`).

## Changes (no role or business effect)

- The project, status, window and the drill-down (cause, responsibility) in the address; the totals first; “Read on … at …” (`ds-asof`).
- The window checked (`checkWindow`) in a linked summary (`ds-error`); the last good window keeps the figures.
- The chart as labelled bars with the days in words; the matrix a table on a phone too with row headers, each cell a pressed button and a total per column; the drill-down a labelled section with Close.
- Exports with working labels and a note; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-223)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's totals | PLAN | on | Totals first, India time, row headers | Pass |
| From after to | PLAN | on | Summary; fixed window kept in the address on reload | Pass |
| A matrix cell | PLAN | on | Drill-down shown | Pass |
| Restricted role | BD | on | No access, names `plan.delay.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): delays are classified by the server (excusable, compensable or not) and their impact comes from the server's time impact analysis on a copy of the schedule as at the event date; working days on the schedule's calendar with its holidays; a calendar is used by schedules only once active. Edits are sent with the version read; India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P384.
