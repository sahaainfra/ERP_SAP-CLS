# P386 Work Authorisations

The registered route is `/site/work-authorisations`, permission `site.work_authorisation.view`, menu: yes (Site), flag `ff.site.p1401`. Floorplan List report (audit: Migrated). Source `src/client/modules/site/WasPage.jsx`.

Roles: The site engineer raises and closes work authorisations; the construction manager (and the project manager outside the plan or in an emergency) approves.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p386-before-1280.png) | [After](p386-after-1280.png) |
| Tablet 768 × 1024 | [Before](p386-before-768.png) | [After](p386-after-768.png) |
| Phone 360 × 740 | [Before](p386-before-360.png) | [After](p386-after-360.png) |

Baseline at `84051265` as SE (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the new form lost on reload; a WA sent with no check (no crew, a quantity of zero, the end before the start, an emergency without its reason); submit and delete on one click; withdraw, cancel and revise asked in a browser prompt; the close form sent unchecked and on one click; print failing silently; times raw; tables without row headers.

## Hooks and services traced

- `GET /site/work-authorisations` (list), `GET /site/work-authorisations/{id}`, `/history`.
- `GET /site/work-authorisations/options?siteId=&date=`.
- `POST /site/work-authorisations`, `PATCH /site/work-authorisations/{id}` (with `rowVersion`).
- `POST /site/work-authorisations/{id}/{submit|withdraw|cancel|amend|close}`, `DELETE …`.
- `GET /site/work-authorisations/{id}/print` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The new form in the address (`new=1`); the list in the address with named phone cards; one WA with “Read on … at …” (`wa-asof`) and history in India time.
- New and edit checked (`checkWa`: site, day, activity, quantity above zero, times, crew, emergency reason, permit, lengths, money) in a linked summary (`wa-error`); the close form checked (`checkClose`, `wa-close-error`) and asked first with the quantity.
- Submit and delete asked first; withdraw, cancel and revise take their reason on the page (`wa-reason-panel`); print through `fetchSiteFile` with a working label and what went wrong.
- Checks, resources, uses and history as labelled regions with row headers; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-226)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's list | SE | on | WA listed | Pass |
| New with nothing filled | SE | on | In the address; summary; nothing sent | Pass |
| Submit a draft | SE | on | Asked first naming it; dismissed sends nothing | Pass |
| Withdraw with “no” | SE | on | Panel says 5 characters; nothing sent | Pass |
| Restricted role | BD | on | No access, names `site.work_authorisation.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P387.
