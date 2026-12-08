# P382 Time Impact Analysis

The registered route is `/plan/tia`, permission `plan.delay.analyse`, menu: yes (Planning & Scheduling), flag `ff.plan.p1305`. Floorplan Form (audit: Migrated). Source `src/client/modules/plan/TiaPage.jsx`.

Roles: The planner models the fragnet of a delay and saves the analysis the delay then uses.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p382-before-1280.png) | [After](p382-after-1280.png) |
| Tablet 768 × 1024 | [Before](p382-before-768.png) | [After](p382-after-768.png) |
| Phone 360 × 740 | [Before](p382-before-360.png) | [After](p382-after-360.png) |

Baseline at `84051265` as PLAN (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project and delay lost on reload; a fragnet with no name, a repeated code or a link with no end sent to the server; save on one click; the before and after drawn with inline widths and no words; the moved-activity table without row headers; remove buttons unnamed.

## Hooks and services traced

- `GET /plan/delays/{id}`, `GET /plan/delays/options?projectId=`, `GET /plan/delays?filter[status]=DRAFT,RETURNED`.
- `POST /plan/delays/{id}/tia/preview`.
- `POST /plan/delays/{id}/tia` (save).

## Changes (no role or business effect)

- The project and delay in the address (`projectId`, `delayId`); “Read on … at …” (`tia-asof`); a hint until a delay is chosen.
- The fragnet checked before the preview and the save (`checkFragnet`: date, at least one activity and one link, codes not repeated, names, whole durations, lags) with each problem naming its row and linking to the cell (`tia-error`).
- Save asked first with the impact in days; working labels.
- The before and after as labelled bars with the figure in words; row headers; each remove button names its row; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-222)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The delay in the address | PLAN | on | Step 2 shown, India time, kept on reload | Pass |
| Preview with an unnamed activity | PLAN | on | Summary linked to the cell; nothing sent | Pass |
| Restricted role | BD | on | No access, names `plan.delay` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): delays are classified by the server (excusable, compensable or not) and their impact comes from the server's time impact analysis on a copy of the schedule as at the event date; working days on the schedule's calendar with its holidays; a calendar is used by schedules only once active. Edits are sent with the version read; India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P383.
