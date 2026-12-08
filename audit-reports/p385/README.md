# P385 Site Work Board

The registered route is `/site/board`, permission `site.work_authorisation.view`, menu: yes (Site), flag `ff.site.p1401`. Floorplan Form (audit: Migrated). Source `src/client/modules/site/BoardPage.jsx`.

Roles: The site engineer moves draft work between fronts; the project manager manages the work fronts; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p385-before-1280.png) | [After](p385-after-1280.png) |
| Tablet 768 × 1024 | [Before](p385-before-768.png) | [After](p385-after-768.png) |
| Phone 360 × 740 | [Before](p385-before-360.png) | [After](p385-after-360.png) |

Baseline at `84051265` as SE (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the site, day, status and zoom lost on reload; the move list visually hidden (a keyboard reached a control no one could see); moves racing; the work front added with no check, renamed in a browser prompt and removed on one click; the lanes drawn with inline styles, not stacking on a phone.

## Hooks and services traced

- `GET /site/board?siteId=&date=`.
- `POST /site/work-authorisations/{id}/move`.
- `GET /site/work-fronts?siteId=`, `POST /site/work-fronts`, `PATCH|DELETE /site/work-fronts/{id}`.

## Changes (no role or business effect)

- The site, day, status and zoom in the address; “Read on … at …” (`bd-asof`).
- Each movable card has a visible, labelled “Move to” list as well as dragging; one move at a time with a working label and Undo naming the card.
- The work front checked (`checkFront`, `wf-error`), renamed on the page (`wf-rename`) and removed only when asked; fronts with row headers.
- Lanes and cards through classes, one column on a phone, an emergency marked by its border and words; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-225)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's board | SE | on | Lanes by front, India time | Pass |
| Move with the list | SE | on | Card in “Zone A pit”; Undo moves it back | Pass |
| Zoom in the address | SE | on | Kept on reload | Pass |
| Named fronts | SE | on | Front listed with a row header | Pass |
| Restricted role | BD | on | No access, names `site.work_authorisation.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P386.
