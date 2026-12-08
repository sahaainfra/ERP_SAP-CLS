# P392 DPR Compliance

The registered route is `/site/dpr-compliance`, permission `site.dpr.report`, menu: yes (Site), flag `ff.site.p1402`. Floorplan Report (audit: Migrated). Source `src/client/modules/site/DprCompliancePage.jsx`.

Roles: The project or construction manager watches the reports sent on time, late and missing; the site engineer reads the same page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p392-before-1280.png) | [After](p392-after-1280.png) |
| Tablet 768 × 1024 | [Before](p392-before-768.png) | [After](p392-after-768.png) |
| Phone 360 × 740 | [Before](p392-before-360.png) | [After](p392-after-360.png) |

Baseline at `e6290f38` as PM (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the window lost on reload; a window over 93 days or ending after today sent and refused; the waiting list hidden when the report failed; units missing on the tiles; the site table without row headers or totals; no read time.

## Hooks and services traced

- `GET /site/dprs/sites`.
- `GET /site/dprs/compliance?from&to&siteId` (not asked while the window is wrong).
- `GET /site/dprs?filter[status]=SUBMITTED&pageSize=10` (the reports waiting).

## Changes (no role or business effect)

- The window and site in the address; a line saying what is shown (`dc-showing`).
- The window checked (`checkRange` and not after today) in a summary linked to the field (`dc-check`); nothing asked while it is wrong.
- “Read on … at …” in India time (`dc-asof`); tiles with units; the site table with row headers and a totals footer; a by-day table (`dc-days`).
- The reports waiting for approval always shown with their own loading and error state (`dc-waiting`).
- Labelled regions; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-232)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's compliance | PM | on | Totals, read time, waiting list in sight | Pass |
| No data (no site day expected) | PM | on | The empty message, zero tiles | Pass |
| Address | PM | on | Window kept on reload | Pass |
| A start after today / 101 days | PM | on | Said on the field; no request sent | Pass |
| Restricted role | BD | on | No access, names `site.dpr.report` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P393.
