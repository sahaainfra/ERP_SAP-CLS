# P037 SoD Rules

The P037–P040 integration refreshed this route’s nine [visual references](../../e2e/a0-visual.spec.js-snapshots) for light, dark and high contrast at 360, 768 and 1280 px. The measurements and approval status below describe the original audit. The integration review did not record a separate module-owner sign-off.

The route is `/admin/sod/rules` in M-IAM. The baseline is `311a68e086f8d285acf5e35e38320a7ec5e805f9` and the implementation is `ef57d9f75661e4a31a9255ddf6f0ea557b318478`. The named prompt contract, standalone module contract and execution guide were unavailable in the checkout. The implementation follows the registered route, the existing list controls, the rule API and the W03 list floorplan.

ITADM can open the route through the menu and by direct link with `iam.sod.view`. PM sees the permission state. Turning off `ff.iam.p0205` hides the menu entry and blocks the direct link. SYSADM uses the existing change request workflow, which requires independent approval by AUD or DIR. The route provides rule detail, history and the role simulation. Export is outside this route's current action set.

The URL preserves search, severity, code order, page and the selected rule. Back restores the list and keyboard focus to the rule opener. Reload reopens the selected rule. The original build lost the detail and filter after reload at each tested width. The server supplies filtered rows, totals and page bounds. The test verifies the WARN result against the API and checks descending code order, an out-of-range page, an empty search and recovery from a simulated 503. Phone users can use the filter sheet and read the labeled rule cards.

| Viewport | Original | Updated |
| --- | --- | --- |
| 1280 × 800 | [Desktop](screens/before-desktop.png) | [Desktop](screens/after-desktop.png) |
| 768 × 1024 | [Tablet](screens/before-tablet.png) | [Tablet](screens/after-tablet.png) |
| 360 × 740 | [Phone](screens/before-mobile.png) | [Phone](screens/after-mobile.png) |

## Visual review

The 360 px legacy snapshot checks exceeded the 1% tolerance across all three themes on both builds. The suite stopped at the first width in each theme. The route scenarios and page crawl separately exercised all three widths.

| Theme | Pixels differing on original build | Pixels differing on updated build |
| --- | ---: | ---: |
| [Light](screens/admin-sod-rules-light-360-actual.png) | 12,513 | 12,013 |
| [Dark](screens/admin-sod-rules-dark-360-actual.png) | 12,356 | 11,931 |
| [High contrast](screens/admin-sod-rules-high-contrast-360-actual.png) | 14,391 | 13,913 |

The brief supplied no approved page and device reference. Visual approval remains pending from the module owner. The stored snapshots are available for comparison against these captures.

## Verification

The production build, scoped lint, TypeScript and registry check for 5,327 routes passed. The nine P037 browser scenarios and nine related checks passed. The redundant mobile crawl was skipped because the desktop crawl covers all three viewport widths. The rule flow tests include independent approval and the resulting rule count. The route checks cover retry, permission and flag states, keyboard focus, a 44 px rule opener and overflow. [Test results](checks.txt)

All 54 service and client checks passed. Coverage includes company and project scope, onboarding-only access, suspension, revocation, session expiry, privileged actions and audit.
