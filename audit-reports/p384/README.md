# P384 Work Calendars

The registered route is `/plan/calendars`, permission `plan.calendar.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1301`. Floorplan Form (audit: Migrated). Source `src/client/modules/plan/CalendarsPage.jsx`.

Roles: The planner drafts calendars; project controls activate and cancel them; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p384-before-1280.png) | [After](p384-after-1280.png) |
| Tablet 768 × 1024 | [Before](p384-before-768.png) | [After](p384-after-768.png) |
| Phone 360 × 740 | [Before](p384-before-360.png) | [After](p384-after-360.png) |

Baseline at `84051265` as PLAN (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a calendar sent with no check (no working day, hours of 25, an exception with no date); save disabled with no word; activate on one click; cancel asked in a browser prompt; the month drawn with colour only; the calendar shown lost on reload.

## Hooks and services traced

- `GET /plan/calendars`, `GET /plan/calendars/{id}/days?from=&to=`.
- `POST /plan/calendars`.
- `POST /plan/calendars/{id}/{activate|cancel}`.

## Changes (no role or business effect)

- The calendar shown and its month in the address (`cal`, `month`); “Read on … at …” (`pcal-asof`).
- The draft checked (`checkCalendar`: code, name, whole hours 1–24, a working day, a reason, each exception's date) in a linked summary (`pcal-error`); save always pressable with a working label.
- Activate asked first naming the calendar; cancel takes its reason on the page (`pcal-reason-panel`).
- The month as a list of days with the working ones also said in words; row headers; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-224)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's calendars | PLAN | on | India time, row headers | Pass |
| Save with nothing filled | PLAN | on | Summary; nothing sent | Pass |
| Activate a draft | PLAN | on | Asked first naming it; dismissed sends nothing | Pass |
| Days shown | PLAN | on | Kept in the address on reload | Pass |
| Restricted role | BD | on | No access, names `plan.calendar.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): delays are classified by the server (excusable, compensable or not) and their impact comes from the server's time impact analysis on a copy of the schedule as at the event date; working days on the schedule's calendar with its holidays; a calendar is used by schedules only once active. Edits are sent with the version read; India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P385.
