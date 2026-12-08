# P390 DPR Register

The registered route is `/site/dprs`, permission `site.dpr.view`, menu: yes (Site), flag `ff.site.p1402`. Floorplan List report (audit: Migrated). Source `src/client/modules/site/DprsPage.jsx`.

Roles: The site engineer reads and sends reports; the construction or project manager decides; managers watch the missing days.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p390-before-1280.png) | [After](p390-after-1280.png) |
| Tablet 768 × 1024 | [Before](p390-before-768.png) | [After](p390-after-768.png) |
| Phone 360 × 740 | [Before](p390-before-360.png) | [After](p390-after-360.png) |

Baseline at `84051265` as SE (synthetic `delaySiteSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list state lost on reload; a photo's markup added through a browser prompt reached only by a mouse; withdraw, cancel and amend asked in a browser prompt; submit, delete and approve on one click; a return without a reason said away from the comment; print, PDF and share failing silently; times raw; tables without row headers.

## Hooks and services traced

- `GET /site/dprs` (list), `GET /site/dprs/missing`, `/history`.
- `GET /site/dprs/{id}`, `/history`.
- `POST /site/dprs/{id}/{submit|withdraw|cancel|amend}`, `DELETE /site/dprs/{id}`.
- `POST /workflow/tasks/{id}/act` (approve, return or reject).
- `PATCH /site/dprs/{id}/photos/{fileId}` (caption, markup).
- `GET /site/dprs/{id}/{print|pdf}` (through `fetchSiteFile`), share through the share sheet.

## Changes (no role or business effect)

- The register in the address with named phone cards; the missing days first with links naming site and day; one report with “Read on … at …” (`dpr-asof`) and times in India time.
- Submit and delete asked first; withdraw, cancel and amend take their reason on the page (`dpr-reason-panel`); the decision checked (`checkDecision`) in a summary linked to the comment, approve asked first; working labels.
- A photo's mark added with a small form (the place from a tap or typed as a share of width and height, the words typed), each mark listed with Remove; print, PDF and shares say what went wrong.
- Sections as labelled regions with row headers; 44 px targets.

## Acceptance checks (`e2e/w08-delay-site.spec.js`, FR-230)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's register | SE | on | Report listed | Pass |
| One report | SE | on | India time | Pass |
| Submit and delete | SE | on | Asked first; dismissed sends nothing, still a draft | Pass |
| Restricted role | BD | on | No access, names `site.dpr.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit`, typecheck, eslint, `tests/tst-page-audit.test.js`: all pass;
- unit tests `tests/w08-cls-checks.test.js` (delay, fragnet, calendar, work front, WA and close, daily lines and window, decision, DPR numbers): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w08-delay-site` (FR-221 to FR-230): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan-delays`, `site-wa`, `site-dpr`, `site-pack34`, `plan`, `pack14-dpr-accessibility`, `field-p16603`, `guides-pack51`, `site-productivity`, `site-progress`, `w06-pages`, `tst-device-matrix`, `proc-mrp`, `pack20-gantt-tablet`, `plan-gantt`, `plan-lookahead`, `w06-plan-tools`: all passed (the site specs accept the questions now asked first; `pack20-gantt-tablet` counts the drawn chart's headings by test id since P372 took the grid roles off the chart).

Commit: `82511713` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P391 onwards.
