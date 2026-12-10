# P542 HSE Dashboard

Route `/hse/dashboard` opens the overview. Its detailed view at `?view=detail` shows filters, KPI tiles, exceptions, the monthly trend, site comparison and permitted downloads. Both entry points require `hse.dashboard.view` and `ff.hse.p1908`.

Baseline `1f8644b7d9fa97a4546a45cfc836372b701c8062`. Implementation `d3597802ffe42cdd279f063905b4b1171c300abc`.

## Browser evidence

The paired images show the HSE engineer (HSEE) in the detailed view with the flag enabled. Each capture includes the full scrollable page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet, 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone, 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

## Acceptance

| Exercise | Expected result checked in Chromium |
| --- | --- |
| Permission and rollout | HSEE has a menu entry and can read the page. SE receives a permission message on direct access and has no menu entry. Switching the company flag off hides the menu entry and shows the disabled-route state to PM. |
| Rates and drilldown | One lost-time injury in 501,000 worked hours gives LTIFR 2 and severity rate 19.96 for ten lost days. Attendance after the injury gives 1,000 safe hours. Selecting the three-day period leaves 1,000 worked hours and one matching injury in the linked register. |
| Filters and recovery | An existing deep link restores site, project and period. A failed request hides the previous figures and retains the selected site. Retry shows 0 worked hours and a dash for the undefined injury rate at the empty site. The original site remains selectable. |
| Trend and accessibility | Each plotted LTIFR value matches its month in the exact-value table. The site selector takes keyboard focus and measures at least 44 px high. The dashboard fits the viewport. |
| Downloads and privacy | PM gets the filtered KPI CSV and monthly PDF. The CSV contains the displayed 1,000 worked hours and omits the fixture's injured person's name. HSEE sees neither download action. |

## Services and scope

The page uses the HSE dashboard query for current results and filter choices. CSV and monthly PDF use the existing dashboard export and report endpoints. The report takes a month plus the project and site. The CSV takes the selected dates, project and site. The incident register now accepts project ID, site ID and incident-date filters from dashboard links. Its permission and row-scope checks still apply.

Service regression coverage includes incident escalation and privacy, permit authority and supporting evidence, overdue observations, independent verification and closure. The camp and ESG browser scenarios exercise neighboring HSE workflows. Physical field-device validation was outside this browser run.

## Design review

The repository documents the Overview floorplan in part 166.5 and the HSE definitions in part 19.08. The separately named prompt contract, module contract and approved HSE-D visual reference were unavailable in the checkout. Visual approval is pending with the HSE module owner, who can compare the paired captures against HSE-D.

## Run results

Pass on all three viewports. The pinned baseline passed three dashboard scenarios. The updated build passed nine Chromium scenarios covering the dashboard, camp and ESG on desktop, tablet and phone. All 36 service tests passed across KPI, incident, permit, safety, camp and ESG suites. The production build, TypeScript check, changed-file ESLint and whitespace checks passed.
