# P404 Productivity Variance and Loss Reasons

The registered route is `/site/productivity-report`, permission `site.productivity.view`, menu: yes (Site), flag `ff.site.p1406`. Floorplan Report. Source `src/client/modules/site/ProductivityReportPage.jsx`.

Roles: Site engineers, construction and project managers record man-hours lost and read the variance by activity, crew, contractor, site or week; PCMGR, PM, CM and audit export it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p404-before-1280.png) | [After](p404-after-1280.png) |
| Tablet 768 × 1024 | [Before](p404-before-768.png) | [After](p404-after-768.png) |
| Phone 360 × 740 | [Before](p404-before-360.png) | [After](p404-after-360.png) |

Baseline at `f7af75a5` as SE (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the grouping held in page state; a loss sent with no check (hours, site, date) and its error one line; the save disabled with no reason when no site was chosen; a loss removed by “×” without asking; exports failing with a generic message; the totals a run-on line; tables without row headers.

## Hooks and services traced

- `GET /site/productivity/report?…&groupBy`.
- `GET /site/productivity/dashboard?…` (projects, sites).
- `GET /site/productivity/options?projectId`.
- `POST /site/productivity/losses`, `DELETE /site/productivity/losses/:id`.
- `GET /site/productivity/report/export?…&format=xlsx|csv|pdf` (through `fetchSiteFile`, only for those holding `site.productivity.export`).

## Changes (no role or business effect)

- The filters and grouping in the address; the dates checked first as on P403.
- `checkLoss`: the site, the day not after today, the reason, hours above 0 up to 240 with at most 3 decimals, a note up to 500; in a summary linked to the field (`pr-loss-error`), a note when saved.
- Removing a loss asked first, named by its day and site, with a working label.
- Exports with a working label, an error that says what went wrong and a note when done; shown only to roles that may export.
- “Read on … at …” (`pr-read`); the totals as labelled values with units; every table with row headers in a labelled region.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-244)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Address | SE | on | The grouping kept on reload | Pass |
| Hours over 240 | SE | on | “240” said on the hours field; nothing sent | Pass |
| A loss recorded | SE | on | Saved, noted, one more row | Pass |
| Remove asked first | SE | on | Cancel sends no DELETE; OK removes the row | Pass |
| Limited connectivity | PM | on | The CSV export fails: said; the Excel export then downloads | Pass |
| Restricted role | BD | on | No access, names `site.productivity.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P405.
