# P105 Document Register

Route `/documents` uses permission `doc.document.view` and company flag `ff.eng.p0410`. Baseline `a7b7a848`. Implementation `517bb998`. The [module completion record](../../docs/erp/COMPLETION/04.10.md), route registration, service and validators supplied the implementation context. The standalone prompt contract, M-ENG contract and execution guide were unavailable.

The URL preserves search, filters, sorting and page. Export applies the same active filters and retains the existing 100-row maximum.

## Acceptance

A deep link restored search and normalized an out-of-range page. The document journey exercised Back navigation. A service test verified inclusion and exclusion of rows in a scoped CSV. The recovery case failed on the baseline and passed on all three devices after the change. The DOC used a synthetic company fixture. AUD could navigate from the menu and open the direct link. EMP saw the access-denied state and had no menu entry. Disabling the company flag removed the AUD menu entry and blocked the direct link.

The production build and type check passed. The three service suites passed all 19 cases. The combined route suite passed all 12 cases. The wider browser run recorded 20 passes, one skip and a mobile drawing-revision failure. Both mobile engineering cases passed when rerun in isolation.

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| desktop 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| tablet 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| mobile 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

## Stored reference comparison

All nine stored image comparisons for this route differed across the light, dark and high-contrast themes at 360, 768 and 1280 pixels. The brief identifies no approved page and device reference.

## Integration review

The combined P103–P107 build at `bd8e50e9` was compared with fresh captures of the original main commit `a7b7a848` using the same Chromium installation, fixtures, viewports and themes. This route passed all nine comparisons at the repository’s 1% pixel threshold. All 45 comparisons across the five routes passed. The 24 route acceptance checks also passed across desktop, tablet and phone. The earlier results against the stored reference images are recorded above.
