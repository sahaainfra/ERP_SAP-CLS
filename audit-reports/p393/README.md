# P393 Weather Log

The registered route is `/site/weather`, permission `site.weather.view`, menu: yes (Site), flag `ff.site.p1403`. Floorplan List report (audit: Migrated, partly). Source `src/client/modules/site/WeatherPage.jsx`.

Roles: The site engineer records the day's weather and any shutdown; managers read the month table and chart.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p393-before-1280.png) | [After](p393-after-1280.png) |
| Tablet 768 × 1024 | [Before](p393-before-768.png) | [After](p393-after-768.png) |
| Phone 360 × 740 | [Before](p393-before-360.png) | [After](p393-after-360.png) |

Baseline at `e6290f38` as SE (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: readings out of range and a shutdown without a reason sent and refused by the server; deleting on one click; the year and chart site lost on reload; labels without units; the month table without row headers or totals; no read time.

## Hooks and services traced

- `GET /site/weather/sites`, `/lookup`, `/monthly?year&siteId`, `/{id}`.
- `POST /site/weather`, `PATCH /site/weather/{id}`, `DELETE /site/weather/{id}`, `POST /site/weather/fetch`.
- List `GET /site/weather` through `ListReport`.

## Changes (no role or business effect)

- The record checked as the server does (`checkWeather`: rain 0–2000 mm, temperatures −80 to 70 °C with the lowest not above the highest, humidity a whole 0–100, wind 0–500, hours 0–24, a shutdown's reason of 5 or more, notes up to 1000) in a summary linked to each field (`wx-error`), what was typed kept.
- Labels with units; deleting asked first; working labels; the record opened with “Read on … at …” (`wx-rec-asof`).
- The year and chart site in the address, the year checked; the list's search, sort and page in the address.
- The month table with row headers and a totals footer; tiles with units; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-233)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's month table | SE | on | Read time, row headers | Pass |
| Address | SE | on | Year kept on reload | Pass |
| Rain 3000 and a shutdown without reason | SE | on | Both said on their fields; no request sent | Pass |
| Delete | SE | on | Asked first; dismissed sends nothing | Pass |
| Restricted role | BD | on | No access, names `site.weather.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P394.
