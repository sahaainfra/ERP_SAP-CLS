# P403 Productivity Dashboard

The registered route is `/site/productivity`, permission `site.productivity.view`, menu: yes (Site), flag `ff.site.p1406`. Floorplan Overview. Source `src/client/modules/site/ProductivityDashboardPage.jsx`.

Roles: Site engineers, construction and project managers, planning and directors read the labour efficiency, losses, alerts and worst performers; every tile opens the report behind it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p403-before-1280.png) | [After](p403-after-1280.png) |
| Tablet 768 × 1024 | [Before](p403-before-768.png) | [After](p403-after-768.png) |
| Phone 360 × 740 | [Before](p403-before-360.png) | [After](p403-after-360.png) |

Baseline at `f7af75a5` as SE (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the filters read from the address once and never written back; a From after To sent and answered with nothing; tiles without units (man-days); the charts' values only in the charts; the crew and contractor tables without row headers; no read time.

## Hooks and services traced

- `GET /site/productivity/dashboard?projectId&siteId&from&to` (not asked while the dates are wrong).
- shared with P404: `ProdFilters`, `qsOf`, `useFilters`, now `rangeError`.

## Changes (no role or business effect)

- The project, site and dates in the address (`useFilters` on `useAddressParams`).
- The dates checked first (both given, the end not before the start, neither after today) in a summary linked to the field (`pd-range-error`); nothing asked of the server while wrong.
- “Read on … at …” (`pd-read`); the tiles with their units; the trend and work-type charts' exact values in tables under them; the crew and contractor tables with row headers; the alert links named for the activity; all links at 44 px.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-243)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's figures | SE | on | Tiles with man-days, crew table or the empty state | Pass |
| Address | SE | on | The project kept on reload | Pass |
| An end before the start | SE | on | “must not be before the start” on To; no request sent; fixing it shows the tiles | Pass |
| Limited connectivity | SE | on | Error with Retry; Retry brings the tiles back | Pass |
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

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P404.
