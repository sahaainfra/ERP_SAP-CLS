# P387 Daily Work Plan

The registered route is `/site/daily-plans`, permission `site.daily_plan.view`, menu: yes (Site), flag `ff.site.p1401`. Floorplan List report (audit: Migrated). Source `src/client/modules/site/DailyPage.jsx`.

Roles: The site engineer plans the next day's work and issues it as work authorisations; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p387-before-1280.png) | [After](p387-after-1280.png) |
| Tablet 768 × 1024 | [Before](p387-before-768.png) | [After](p387-after-768.png) |
| Phone 360 × 740 | [Before](p387-before-360.png) | [After](p387-after-360.png) |

Baseline at `84051265` as SE (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the new plan's site, day and source lost on reload; blank lines dropped without a word on save; unsaved changes not said; the time window sent unchecked; issue on a browser confirm with no check and cancel in a browser prompt; the grid without row headers and its cells unnamed; times raw.

## Hooks and services traced

- `GET /site/daily-plans` (list), `GET /site/daily-plans/{id}`.
- `POST /site/daily-plans` (from WEEKLY, YESTERDAY or EMPTY).
- `PATCH /site/daily-plans/{id}` (lines, with `rowVersion`).
- `POST /site/daily-plans/{id}/{issue|cancel}`.

## Changes (no role or business effect)

- The new plan's site, day and source in the address; “Read on … at …” (`dp-asof`); the list in the address.
- The lines checked before saving (`checkDailyLines`: an activity and a quantity above zero) and the window before issuing (`checkWindow`), each problem naming its line and linking to the cell (`dp-error`); unsaved changes said (`dp-unsaved`).
- Issue asked first with the number of lines; cancel takes its reason on the page (`dp-reason`); working labels.
- The grid a table on a phone too, with row headers and each cell named by its line; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-227)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Source in the address | SE | on | EMPTY checked | Pass |
| Save with a blank line | SE | on | Summary naming line 2; nothing sent | Pass |
| End before start | SE | on | Summary; then issue asked first | Pass |
| Restricted role | BD | on | No access, names `site.daily_plan.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P388.
