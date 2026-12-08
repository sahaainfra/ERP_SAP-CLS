# P406 Productivity Records

The registered route is `/site/productivity-records`, permission `site.productivity.view`, menu: yes (Site), flag `ff.site.p1406`. Floorplan List report. Source `src/client/modules/site/ProductivityRecordsPage.jsx`.

Roles: Anyone who reads productivity opens the records behind a figure; a drill-down arrives with its filter in the address.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p406-before-1280.png) | [After](p406-after-1280.png) |
| Tablet 768 × 1024 | [Before](p406-before-768.png) | [After](p406-after-768.png) |
| Phone 360 × 740 | [Before](p406-before-360.png) | [After](p406-after-360.png) |

Baseline at `f7af75a5` as SE (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list's own search, sort and page not kept in the address (only the drill-down filter arrived); the heading hidden; the links to the dashboard and report small and inside an actions row; the list's sort buttons, filter chips and row links under 44 px.

## Hooks and services traced

- `GET /site/productivity/rows` (ListReport `site.productivity`, now `address`).
- `/ui/lists/site.productivity/export`.

## Changes (no role or business effect)

- ListReport `address`: the search, sort, page and filters follow into the address.
- The page heading shown; the links in a labelled navigation at 44 px.
- The list's sort buttons, chips, “remove the filter”, “clear all” and row links at 44 px on the CLS pages (scoped rules in `site-cls.css`; the shared component unchanged).

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-246)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| A drill-down filter | SE | on | `filter[activity]=A10` kept on reload, rows shown | Pass |
| Navigation | SE | on | The report link opens the report | Pass |
| Restricted role | BD | on | No access | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P407.
