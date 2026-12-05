# P065 Object Page

Route `/admin/design-system/object-page` requires `ui.styleguide.view` and `ff.ui.p0304`. The test uses a system administrator in an isolated company. A site engineer is denied at both the menu and direct URL. Links to the reference register also require `core.sample.use` and its separate `ff.ui.p0302` flag.

The gallery demonstrates record layout and feedback. The useSampleRequest call displayed in the code example is documentation. The page itself does not fetch a particular request or interpret a record ID. Its reference link opens Sample Material Requests, where opening a row uses the existing `?open=<id>` record deep link. Versions, related records, allowed actions, approval history and print belong to that record.

The progress, confirmation, and offline controls are examples. The reason-code picker reads the existing reason catalogue. The offline example now renders inside the gallery. A browser check turns on real offline mode while the preview is open and confirms dismissing the preview leaves the real shell banner visible.

## Browser evidence

| Viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The scoped browser checks cover signed-in navigation, access flags, switching companies, responsive overflow and keyboard interaction. Separate password and MFA sign-ins verified the direct bookmark on desktop and phone.

Baseline `d2b4d99f3f15d154c33f1ae92ca3446868a3fd53`. Implementation `e58a0ac104b0b285c5ba9c5f53660416370c2dcc`. The W03 floorplan and the 03.03 and 03.04 discovery and completion records provided the design contracts. The standalone prompt contract, module contract and execution guide were unavailable.

## Visual comparison

Each link shows the SUPADM candidate. The percentage gives the difference against the repository snapshot at a 1% tolerance. The SYSADM captures above show the acceptance role.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [5.17%](themes/admin-design-system-object-page-light-360.png) | [3.32%](themes/admin-design-system-object-page-light-768.png) | [2.67%](themes/admin-design-system-object-page-light-1280.png) |
| dark | [5.13%](themes/admin-design-system-object-page-dark-360.png) | [3.37%](themes/admin-design-system-object-page-dark-768.png) | [2.70%](themes/admin-design-system-object-page-dark-1280.png) |
| high-contrast | [5.95%](themes/admin-design-system-object-page-high-contrast-360.png) | [4.65%](themes/admin-design-system-object-page-high-contrast-768.png) | [3.75%](themes/admin-design-system-object-page-high-contrast-1280.png) |

All nine comparisons exceeded the previous references’ tolerance. The page owner approved these nine captures on 2026-12-05. They are now the route’s repository references.

## Final verification

All 12 route checks and four authenticated bookmarks passed across the two galleries. The reference list, record, gallery accessibility and offline-shell regression run passed 20 checks with four configured viewport skips. The PWA and masked-export run passed 16 checks. A separate browser run verified that Back restores the saved register filter, sort and row count after opening a record. All 35 service, permission and design-system checks passed, along with the production build, TypeScript, scoped ESLint and generated page audit.

The final Chromium run matched all 18 approved theme references. Service workers were blocked for that visual run after an application-update banner appeared in a dark tablet capture. PWA behavior was verified separately with service workers enabled.
