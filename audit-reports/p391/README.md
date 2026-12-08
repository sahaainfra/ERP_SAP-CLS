# P391 Daily Site and Progress Reports

The registered route is `/site/dpr-report`, permission `site.dpr.report`, menu: yes (Site), flag `ff.site.p1402`. Floorplan Report (audit: Migrated). Source `src/client/modules/site/DprReportPage.jsx`.

Roles: The project or construction manager reads the day, week, month or a window of up to 93 days and exports it; the site engineer reads the same report (SE also holds `site.dpr.report`).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p391-before-1280.png) | [After](p391-after-1280.png) |
| Tablet 768 × 1024 | [Before](p391-before-768.png) | [After](p391-after-768.png) |
| Phone 360 × 740 | [Before](p391-before-360.png) | [After](p391-after-360.png) |

Baseline at `e6290f38` as PM (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the period, day and site lost on reload; a window over 93 days sent and refused by the server; exports failing silently with no working label; the labour and work tables without row headers; no read time; man-days without a unit.

## Hooks and services traced

- `GET /site/dprs/sites`.
- `GET /site/dprs/report?period&date|from&to&siteId` (`useQuery`, not asked while the window is wrong).
- `GET /site/dprs/report/export?…&format=xlsx|pdf|csv` (through `fetchSiteFile`).
- reconciliation panel (`ff.workforce.dpr_reconciliation`) unchanged.

## Changes (no role or business effect)

- The period, day, window and site in the address (`useAddressParams`), so a link, reload and Back show the same report; a line saying what is shown (`dr-showing`).
- The window checked as the server does (`checkRange`: both dates, end not before start, at most 93 days) in a summary linked to the field (`dr-check`); nothing is asked of the server while it is wrong.
- “Read on … at …” in India time with Refresh (`dr-asof`); man-days with their unit; the labour total in a footer.
- Exports with a working label, an error that says what went wrong (`dr-file-error`) and a note when done (`dr-file-note`); print kept.
- Tables in labelled regions with row headers; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-231)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's report for yesterday | PM | on | One report, the mason gang's labour with row headers | Pass |
| Address | PM | on | Day and site kept on reload | Pass |
| A window of 121 days | PM | on | “at most 93 days” on the To field; no request sent | Pass |
| Limited connectivity | PM | on | Error with Retry; Retry brings the report back | Pass |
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

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P392.
