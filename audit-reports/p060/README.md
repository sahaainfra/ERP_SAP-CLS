# P060 Technical Console

Route `/admin/console` requires `ui.console.view` and uses the company flag `ff.ui.p0305`. Baseline `2bed21e0`. Implementation `d2fbee40`. The W03 Report floorplan and the 03.05 shell records supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable.

The console lists the destinations returned in the current user's console group in registry order, excluding the console itself. The heading gives the number of links. A successful empty result shows zero and a role-specific message. Build information comes from the separate About endpoint and requires `core.about.view`. The build timestamp appears only when supplied by that endpoint. This page has no editable reporting period, filters, export or approval actions.

## Browser checks

| Scenario | Role and flag | Observed outcome |
| --- | --- | --- |
| Open the console from the desktop menu and by direct link on touch devices | IT administrator, on | The count and every destination matched the role's navigation response, in order. Keyboard activation opened the expected route. |
| Build endpoint unavailable | IT administrator, on | Destinations remained available. Retry displayed the fixture version and build timestamp. |
| Empty destination group | System administrator, on | The report showed zero destinations and retained authorized build information. |
| Restricted menu and direct link | Site engineer, on | The menu omitted the link and direct entry displayed the permission state. |
| Company flag disabled | System administrator, off | The fallback shell displayed the disabled-flag message and withheld build information. |

All twelve scenario runs passed across the three Chromium viewports. The route crawl checked the shell, page heading, title, loading state, horizontal overflow and console errors. Its desktop axe scan passed.

| System administrator viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The owner approved the updated phone, tablet and desktop screenshots on 5 December 2026.

## P058–P060 verification

The production build, TypeScript check and ESLint on the changed source and specs passed. The 24 route-specific browser checks, six Home insights and chart checks, and the combined three-route crawl passed. In the broader shell, PWA, accessibility and crawl run, 43 checks passed, three were skipped by the specs, and two component-gallery heading checks timed out. Both passed on rerun.

The initial unit and API run passed 24 of 25 checks. The catalogue checker could not identify a Field Scanner translation chosen inside a conditional expression. The same assertion failed at baseline commit `47644795`. After making both translation calls explicit, all 25 checks passed on 5 December 2026.

The repository visual regression fixture also covers this route in light, dark and high contrast at 360, 768 and 1280 pixels. References above the existing 1% tolerance were refreshed for the approved implementation.
