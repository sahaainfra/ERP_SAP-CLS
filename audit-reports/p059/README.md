# P059 Navigation Registry

Route `/admin/navigation` uses `ff.ui.p0305`. Baseline `47644795`. Implementation `2bed21e0`.

The Form floorplan preserves the registry's search, placement filter, JSON export, change history and two-administrator approval flow. Changes send the entry code, version, reason and edited fields. A stored icon outside the current picker catalogue remains selected. An unchanged group produces no request. A repeated submission produces one request, and a simulated conflict retains the label and reason.

The shell checks exercise a submitted change, a second administrator's approval, history, JSON download and mixed import results. The import API accepts up to 100 entries per request. The page reports oversized files before sending any entries. A larger export must be split before import. A system administrator with `ui.nav.manage` sees the registry. A site engineer gets the denial state and a 403 from the registry API.

## Browser evidence

The Chromium route crawl completed at all three sizes. It checked the shell, heading, document title, loading state, console errors and horizontal overflow, and ran axe at desktop width. The screenshots use a system administrator in a synthetic company with the shell enabled.

| Viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The W03 floorplans and 03.05 shell records supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable. The owner approved the updated phone, tablet and desktop screenshots on 5 December 2026.

The repository visual regression fixture also covers this route in light, dark and high contrast at 360, 768 and 1280 pixels. References above the existing 1% tolerance were refreshed for the approved implementation.
