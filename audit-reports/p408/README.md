# P408 Quantity and Rate Variance Analysis

The registered route is `/site/control-variance`, permission `site.control.view`, menu: yes (Site), flag `ff.site.p1407`. Floorplan Report. Source `src/client/modules/site/ControlVariancePage.jsx`.

Roles: Those who read project control analyse the variance by WBS, cost code, cost head or resource; PCMGR, PD, PM and audit export it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p408-before-1280.png) | [After](p408-after-1280.png) |
| Tablet 768 × 1024 | [Before](p408-before-768.png) | [After](p408-after-768.png) |
| Phone 360 × 740 | [Before](p408-before-360.png) | [After](p408-after-360.png) |

Baseline at `f7af75a5` as PM (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project, grouping and month held in page state; exports failing with a generic message and no working label; the table without row headers; a variance's sign shown by colour only; no read time.

## Hooks and services traced

- `GET /site/control/projects`.
- `GET /site/control/variance?projectId&groupBy&period`.
- `GET /site/control/variance/export?…&format=xlsx|csv|pdf` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The project, grouping and month in the address; the month checked first.
- Exports with a working label, an error that says what went wrong and a note when done.
- “Read on … at …” (`cvr-read`); rows and totals with row headers in a labelled region; each variance's sign said in words for screen readers (adverse, favourable).

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-248)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Address | PM | on | The grouping kept on reload | Pass |
| Rows and totals | PM | on | Row headers on both | Pass |
| Limited connectivity | PM | on | The PDF export fails: said; the CSV then downloads and is noted | Pass |
| A wrong month | PM | on | “YYYY-MM” said | Pass |
| Restricted role | BD | on | No access, names `site.control.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P409.
