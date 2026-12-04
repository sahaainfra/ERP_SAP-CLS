# P057 Field Scan

The scanner at `/field/scan` looks up one QR code, barcode or printed document number through `GET /api/v1/ui/qr/resolve`. A single match opens its record. Multiple matches require a selection. The resolver enforces the record's permissions and company scope. A recent scan is a shortcut to that record within the same tab, signed-in company, user and roles. Older history has no ownership information and is discarded.

The baseline is `05193f6300e9dd6d29dedf52a22d7df398174021`. The implementation is `6de4ccea9660ce618ea2d5152feac42dbb84881f`. The W03 Report floorplan and the 03.06 discovery and completion records supplied the project context. The standalone prompt contract, module contract and execution guide were unavailable.

## Browser evidence

The project manager scanned a submitted synthetic material request by its document number and returned to the scanner. The resulting history contained one entry. Keyboard activation opened the same record. Its title and history were isolated across companies, people and roles. The route has no date-dependent result, filter, aggregate, export or approval operation.

| Viewport | Original project manager | Updated project manager |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The scanner is available to signed-in staff when `ff.ui.p0306` is on. The site engineer test checks the menu and direct route with the flag enabled and disabled. The access tests also distinguish the right to use the scanner from the right to open a particular material request.

## Verification

All 12 route-specific browser cases passed on the final build. They exercise the populated and empty history, identity switches, flag changes, keyboard focus, 44 px controls, horizontal overflow, ambiguous selection, offline photo retry, and a delayed photo completing after navigation. The two authenticated bookmark checks and all 15 permission, device API, localization and Field service tests passed.

The broader scanner, accessibility, route crawl and PWA run recorded 25 passes and one configured skip. The desktop crawl covers all three viewport sizes. The key-page accessibility scan included the site engineer scanner on both desktop and phone and reported no serious or critical findings. The production build, TypeScript, scoped ESLint and UI v3 audit passed.

## Theme comparison

The repository visual fixture uses SUPADM. Each cell links to the updated capture and gives the percentage of pixels that differed from the existing reference. The repository tolerance is 1%.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [5.94%](themes/field-scan-light-360.png) | [2.47%](themes/field-scan-light-768.png) | [2.60%](themes/field-scan-light-1280.png) |
| dark | [5.88%](themes/field-scan-dark-360.png) | [2.48%](themes/field-scan-dark-768.png) | [2.61%](themes/field-scan-dark-1280.png) |
| high-contrast | [6.25%](themes/field-scan-high-contrast-360.png) | [2.67%](themes/field-scan-high-contrast-768.png) | [2.81%](themes/field-scan-high-contrast-1280.png) |

All nine exceeded the prior tolerance. Following the request to complete and merge P057, these captures were adopted as the visual references. All nine comparisons passed in a fresh Chromium run. Camera and photo tests use a simulated detector in Chromium. Physical Android and iOS camera acceptance remains a separate device check.
