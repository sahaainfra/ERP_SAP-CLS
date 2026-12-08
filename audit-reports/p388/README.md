# P388 Approve and Close WA

The registered route is `/site/wa-mobile`, permission `site.work_authorisation.view`, menu: yes (Site), flag `ff.site.p1401`. Floorplan Form (audit: Migrated). Source `src/client/modules/site/MobilePage.jsx`.

Roles: The construction manager approves, returns or rejects WAs and closes them on a phone.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p388-before-1280.png) | [After](p388-after-1280.png) |
| Tablet 768 × 1024 | [Before](p388-before-768.png) | [After](p388-after-768.png) |
| Phone 360 × 740 | [Before](p388-before-360.png) | [After](p388-after-360.png) |

Baseline at `84051265` as CM (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the day lost on reload; approve on one click; a return without a reason said in one line not tied to the comment; no working label on the button pressed; the close form unchecked and on one click; the large buttons and column width as inline styles; buttons not naming their WA.

## Hooks and services traced

- `GET /site/wa-mobile?date=`.
- `POST /workflow/tasks/{id}/act` (approve, return or reject; the engine's own task).
- `POST /site/work-authorisations/{id}/close`.

## Changes (no role or business effect)

- The day in the address; “Read on … at …” (`mb-asof`), refreshed every minute; the offline state said.
- Return and reject checked for a reason (`checkDecision`) in a summary linked to the comment (`mb-error`); approve asked first naming the WA; a working label on the button pressed.
- Each card a labelled item; each button names its WA; the close form checked and asked first (shared with P386).
- Large buttons and the column through classes; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-228)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's queue | CM | on | WA to approve, India time | Pass |
| Return with no reason | CM | on | Summary; nothing sent | Pass |
| Approve | CM | on | Asked first; dismissed sends nothing; accepted approves | Pass |
| Day in the address | CM | on | Kept on reload | Pass |
| Restricted role | BD | on | No access, names `site.work_authorisation.view` | Pass |
| Three sizes | CM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P389.
