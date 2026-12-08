# P402 Client Progress Report

The registered route is `/site/client-progress`, permission `site.period.view`, menu: yes (Site), flag `ff.site.p1405`. Floorplan Report. Source `src/client/modules/site/ClientProgressPage.jsx`.

Roles: Project managers and directors read and export the report the client receives (percentages and dates, no cost); print, PDF and Excel.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p402-before-1280.png) | [After](p402-after-1280.png) |
| Tablet 768 × 1024 | [Before](p402-before-768.png) | [After](p402-after-768.png) |
| Phone 360 × 740 | [Before](p402-before-360.png) | [After](p402-after-360.png) |

Baseline at `f7af75a5` as PM (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project and period held in page state (a link from the period page worked once, a reload lost the choice); exports failing with a generic message and no working label; the S-curve's values only in the chart; the WBS and milestone tables without row headers; no read time.

## Hooks and services traced

- `GET /site/progress/projects` (ProjectDay).
- `GET /site/periods?filter[projectId]&filter[status]=APPROVED`.
- `GET /site/progress/client-report?projectId&periodId`.
- `GET /site/progress/client-report/export?…&format=pdf|xlsx` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The project and period in the address (`useAddressParams`).
- Exports with a working label, an error that says what went wrong (`cli-file-error`) and a note when done (`cli-file-note`); print kept.
- “Read on … at …” (`cli-read`); the tiles as shared KPI tiles; the S-curve's exact values in a table under it (`cli-curve-values`); WBS (indented by class) and milestones with row headers.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-242)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| A closed period's snapshot | PM | on | `data-live=0`, no ₹ on the page, WBS rows with row headers, curve values by date | Pass |
| Address | PM | on | The period kept on reload | Pass |
| Limited connectivity | PM | on | The PDF export fails: “could not be reached” said; the Excel export then downloads and is noted | Pass |
| Restricted role | BD | on | No access, names `site.period.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P403.
