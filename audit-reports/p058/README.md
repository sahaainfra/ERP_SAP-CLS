# P058 Home

Route `/home` uses `ff.ui.p0305`. Baseline `47644795`. Implementation `2bed21e0`.

Home uses the Overview floorplan. It shows the signed-in person's pending approvals, active drafts and queued or running exports. Each card links to the destination authorized by the navigation service. Draft and export counts belong to the current user and company. The counters have no period selector or report timestamp. Role insights continue to use the existing dashboard component and its separate flag.

The browser checks reconcile the seeded approval count, open drafts from a zero counter, exercise favourites and recent records, and distinguish a failed request from an empty result. Project managers and site engineers can open Home. Switching off the shell flag for the fixture company displays the existing disabled-shell message. The shell supplies the Home tab title.

## Browser evidence

The Chromium route crawl completed at all three sizes. It checked the shell, heading, document title, loading state, console errors and horizontal overflow, and ran axe at desktop width. The screenshots use a system administrator in a synthetic company with the shell enabled.

| Viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The W03 floorplans and 03.05 shell records supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable. The owner approved the updated phone, tablet and desktop screenshots on 5 December 2026.

The repository visual regression fixture also covers this route in light, dark and high contrast at 360, 768 and 1280 pixels. References above the existing 1% tolerance were refreshed for the approved implementation.
