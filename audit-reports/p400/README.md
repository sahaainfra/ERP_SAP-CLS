# P400 Progress by WBS and Activity

The registered route is `/site/progress-report`, permission `site.period.view`, menu: yes (Site), flag `ff.site.p1405`. Floorplan Form (audit: Migrated). Source `src/client/modules/site/ProgressReportPage.jsx`.

Roles: The project manager reads and exports the report (`site.period.export`); cost columns only for those holding `site.period.cost`.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p400-before-1280.png) | [After](p400-after-1280.png) |
| Tablet 768 × 1024 | [Before](p400-before-768.png) | [After](p400-after-768.png) |
| Phone 360 × 740 | [Before](p400-before-360.png) | [After](p400-after-360.png) |

Baseline at `e6290f38` as PM (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project, day and node lost on reload; exports failing silently with no working label and buttons named only “XLSX”; the export silently holding the whole project when a node is chosen; tables without row headers; no read time.

## Hooks and services traced

- `GET /site/progress/projects`.
- `GET /site/progress/report?projectId&asOf&wbsId`.
- `GET /site/progress/report/export?projectId&asOf&format` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The project, day and WBS node in the address; a day after today held to today.
- “Read on … at …” (`rep-read`); the project's figures as labelled values (`rep-totals`).
- Exports shown only to those who may export, named (“Export the report as CSV”), with a working label, an error saying what went wrong and a note when done; a note that the file holds the whole project when a node is chosen (`rep-export-scope`).
- Tables with row headers in labelled regions; WBS levels indented by class; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-240)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's report | PM | on | Read time, totals, row headers | Pass |
| A node chosen | PM | on | In the address, kept on reload; scope note shown | Pass |
| Export CSV | PM | on | File downloaded, note shown | Pass |
| Restricted role | BD | on | No access, names `site.period.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P401 onwards.
