# P389 DPR Entry

The registered route is `/site/dpr-entry`, permission `site.dpr.create`, menu: yes (Site), flag `ff.site.p1402`. Floorplan Form (audit: Migrated). Source `src/client/modules/site/DprEntryPage.jsx`.

Roles: The site engineer or supervisor fills the daily progress report on a phone, with or without signal.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p389-before-1280.png) | [After](p389-after-1280.png) |
| Tablet 768 × 1024 | [Before](p389-before-768.png) | [After](p389-after-768.png) |
| Phone 360 × 740 | [Before](p389-before-360.png) | [After](p389-after-360.png) |

Baseline at `84051265` as SE (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the site, day and scope lost on reload; numbers sent unchecked (a head count of 2.5, 25 hours, rain of 12.5 mm) and refused by the server as keys; the problems listed as field codes away from the step that holds them; send for approval on one click; no working label; remove buttons unnamed; the large controls and step buttons as inline styles (the steps at 40 px).

## Hooks and services traced

- `GET /site/dprs/sites`, `GET /site/dprs/prefill?siteId=&date=&scope=`, `GET /site/dprs/options?siteId=`.
- `POST /site/dprs`, `PATCH /site/dprs/{id}` (with `rowVersion`), `POST /site/dprs/{id}/submit`.
- the photos uploaded through the files service, then `PATCH /site/dprs/{id}/photos/{fileId}` (caption, time, position).
- the offline engine's `dpr` command (queued with its photos, sent when the signal returns).

## Changes (no role or business effect)

- The site, day and scope in the address; the edited report with “Read on … at …” (`dpr-asof`); the offline state, the queue and its count kept in sight (`dpr-net`, `dpr-queued`).
- Every number checked before sending (`checkDpr`) and each line still needing a reason, in one summary that names the step and line and links to the field, opening its step (`dpr-error`); the prefill's failure and the server's refusal in the same summary with the reference.
- Send for approval asked first; working labels; each remove button named by its line.
- Large inputs, buttons and the steps (44 px) through classes; the photo picker's input covers its button.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-229)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Scope in the address | SE | on | Supervisor kept on reload; offline state shown | Pass |
| Rain of 12.5 mm | SE | on | Summary; notes step opened; the link focuses the field; nothing sent | Pass |
| Restricted role | BD | on | No access, names `site.dpr.create` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P390.
