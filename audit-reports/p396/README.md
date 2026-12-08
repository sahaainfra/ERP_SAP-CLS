# P396 Visitor Log

The registered route is `/site/visitors`, permission `site.visitor.view`, menu: yes (Site), flag `ff.site.p1403`. Floorplan List report (audit: Migrated, partly). Source `src/client/modules/site/VisitorsPage.jsx`.

Roles: The site engineer records the visits of officials, the client and the consultant; managers read them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p396-before-1280.png) | [After](p396-after-1280.png) |
| Tablet 768 × 1024 | [Before](p396-before-768.png) | [After](p396-after-768.png) |
| Phone 360 × 740 | [Before](p396-before-360.png) | [After](p396-after-360.png) |

Baseline at `e6290f38` as SE (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a visit with a short name, no purpose or a time out before the time in sent and refused; deleting on one click; the list state lost on Back; no read time.

## Hooks and services traced

- `GET /site/visitors/sites`, `/{id}`, `GET /site/hindrances/options?siteId` (letters).
- `POST /site/visitors`, `PATCH /{id}`, `DELETE /{id}`.
- List `GET /site/visitors` through `ListReport`.

## Changes (no role or business effect)

- A visit checked (`checkVisitor`: name 2–120, purpose 3–500, times as HH:MM, the time out not before the time in) in a summary linked to each field (`vis-error`), what was typed kept; a note when added.
- Deleting asked first; working labels; a visit opened with “Read on … at …” (`vis-asof`).
- The list's search, sort and page in the address; Back from a visit shows the list as it was; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-236)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's log | SE | on | Visitor listed | Pass |
| Name 1 character, out before in | SE | on | Both said on their fields; no request sent | Pass |
| One visit | SE | on | Read time, values kept | Pass |
| Delete | SE | on | Asked first; dismissed sends nothing | Pass |
| Restricted role | BD | on | No access, names `site.visitor.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P397.
