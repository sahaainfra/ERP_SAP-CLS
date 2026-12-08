# P381 Delay Register

The registered route is `/plan/delays`, permission `plan.delay.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1305`. Floorplan List report (audit: Migrated). Source `src/client/modules/plan/DelaysPage.jsx`.

Roles: The planner records delays and links their evidence; the project manager and commercial manager approve; a restricted reader reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p381-before-1280.png) | [After](p381-after-1280.png) |
| Tablet 768 × 1024 | [Before](p381-before-768.png) | [After](p381-after-768.png) |
| Phone 360 × 740 | [Before](p381-before-360.png) | [After](p381-after-360.png) |

Baseline at `84051265` as PLAN (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a new delay or an edit sent with no check (a title of two letters, a finish before the start); withdraw, cancel and amend asked in a browser prompt; submit, delete and unlinking evidence on one click; print failing silently; times shown as raw UTC; the analysis and history tables without row headers; the list state lost on reload.

## Hooks and services traced

- `GET /plan/delays` (search, sort, page, `filter[...]`).
- `GET /plan/delays/{id}`, `/history`, `GET /plan/delays/options?projectId=`.
- `POST /plan/delays`, `PATCH /plan/delays/{id}` (with `rowVersion`).
- `POST /plan/delays/{id}/{submit|withdraw|cancel|amend}`, `DELETE /plan/delays/{id}`.
- `GET /plan/delays/{id}/evidence/candidates`, `POST /plan/delays/{id}/evidence`, `DELETE /plan/delays/{id}/evidence/{eid}`.
- `GET /plan/delays/{id}/print` (through `fetchPlanFile`).

## Changes (no role or business effect)

- The list in the address with named phone cards; one delay with “Read on … at …” (`dl-asof`) and its analyses and history in India time with row headers.
- New and edit checked (`checkDelay`: project, title 3–200, dates, finish not before start, text lengths) in a linked summary (`dl-error`); evidence checked before linking (`dl-ev-error`).
- Submit (with the number of evidence items), delete and unlinking asked first; withdraw, cancel and amend take their reason on the page (`dl-reason`); working labels; print says what went wrong.
- The activity list scrolls in its own box; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-221)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's list | PLAN | on | Approved delay listed | Pass |
| New with nothing filled | PLAN | on | Summary; nothing sent | Pass |
| Approved delay | PLAN | on | Locked, analysis and history in India time with row headers | Pass |
| Submit a draft | PLAN | on | Asked first naming it; dismissed sends nothing | Pass |
| Restricted role | BD | on | No access, names `plan.delay.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): delays are classified by the server (excusable, compensable or not) and their impact comes from the server's time impact analysis on a copy of the schedule as at the event date; working days on the schedule's calendar with its holidays; a calendar is used by schedules only once active. Edits are sent with the version read; India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P382.
