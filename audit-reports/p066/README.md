# P066 Page Patterns

The design gallery at `/admin/design-system/patterns` uses a fixed sample contract and chart data. SYSADM has the required `ui.styleguide.view` permission. SE is denied. The route and menu are controlled by the company flag `ff.ui.p16602`. Opening the real Client Bills register requires `bill.client_bill.view` and `ff.bill.p2203`.

The two charts show April through July, with cumulative amounts in ₹ lakh. Each month is a point in a series. Adding the months together would double-count prior work. Both chart tables and both CSV downloads use these rows:

| Month | Planned | Billed | Certified |
| --- | ---: | ---: | ---: |
| Apr | 120 | 100 | 90 |
| May | 180 | 170 | 150 |
| Jun | 240 | 205 | 196 |
| Jul | 310 | 290 | 260 |

The money tile independently demonstrates a ₹2.43 crore amount with the exact rupee value available to assistive technology. The examples do not query company transactions or depend on today’s date. The page has no date filter, submit action or approval flow. Its chart exports are local CSV and PNG downloads. The empty chart and empty card demonstrate how missing data is presented.

## Role and device evidence

| SYSADM viewport | Baseline | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

Baseline `a03c419c9b4a4961236f4155867f76d14680b9c8`. Implementation `d1cf937974321e17b975aa43861843d3d1e3aea6`. The W03 Report floorplan and the discovery and completion records for 166.2 supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable.

## Theme comparisons

Each cell links to the SUPADM capture and gives the percentage of pixels differing from the existing repository reference. The threshold is 1%.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [4.73%](themes/admin-design-system-patterns-light-360.png) | [4.03%](themes/admin-design-system-patterns-light-768.png) | [3.67%](themes/admin-design-system-patterns-light-1280.png) |
| dark | [4.71%](themes/admin-design-system-patterns-dark-360.png) | [4.00%](themes/admin-design-system-patterns-dark-768.png) | [3.66%](themes/admin-design-system-patterns-dark-1280.png) |
| high-contrast | [5.38%](themes/admin-design-system-patterns-high-contrast-360.png) | [5.71%](themes/admin-design-system-patterns-high-contrast-768.png) | [5.09%](themes/admin-design-system-patterns-high-contrast-1280.png) |

All nine captures exceeded the prior tolerance. The page owner approved these references on 2026-12-05.

## Final verification

All nine route tests passed across the three viewports. They compared the exact chart tables and CSV contents, checked both PNG filenames and signatures, exercised fragment bookmarks, keyboard focus and Back, and checked the real billing link with SYSADM and combined SYSADM/PM permissions. Separate password and MFA sign-ins returned to the page on phone and desktop.

The chart accessibility, route crawl, low-bandwidth and offline-shell checks recorded seven passes and one configured viewport skip. All 20 broader accessibility and PWA checks passed, as did the 20 device, permission, design and chart unit checks. The production build, TypeScript, scoped ESLint and UI page audit passed. A fresh browser run matched all nine approved repository screenshots.
