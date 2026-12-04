# P056 Field Home

The signed-in Field Home at `/field` shows task counts for the current company, user, permissions and Indian business day. The device queue counts unsent items separately. Opening a card navigates to its existing workflow. The report has no user-selected filters or export action.

The baseline is `164c858d4d445c58130d9e3465149d2c7479d72f`. Implementation commit `041a6abf87997d0d586d99f6c2dc3da9c8a9dcb1` uses the W03 Report floorplan and the 03.06 discovery and completion records. The standalone prompt contract, module contract and execution guide were unavailable.

## Browser acceptance

| Viewport | Site engineer baseline | Updated site engineer | Functional result |
| --- | --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) | 3 passed |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) | 3 passed |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) | 3 passed |

At each size, one seeded active site produced one daily progress report task. The test checked each returned card’s count and destination, confirmed the DPR quick action, and checked for horizontal overflow. The controlled clock and network test checked keyboard focus, the 44 px refresh target, cached counts, an offline midnight rollover, zero counts, unavailable counts and recovery after a server error.

In the same browser, switching to a project manager at a second company removed the first company's DPR count. The menu showed Field Home with `ff.ui.p0306` enabled. Disabling it removed the menu entry and blocked direct navigation. Disabling `ff.eng.p0415` removed the sync link while keeping the device count visible. Two additional signed-in project manager bookmark checks passed on phone and desktop.

The production build, TypeScript, scoped ESLint and UI v3 audit passed. All 15 route-permission, device API and Field service tests passed. The broader accessibility, route crawl, field workflow and PWA run recorded 49 passes and nine viewport-specific skips.

## Visual review

The site engineer images above use a populated fixture. The repository's separate theme fixture uses SUPADM. The table records the comparison against the previous references. Each cell links to the approved theme capture. The automated limit is 1% differing pixels.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| Light | [Pass](themes/field-light-360.png) | [Pass](themes/field-light-768.png) | [12,837 differing pixels, 1.25%](themes/field-light-1280.png) |
| Dark | [Pass](themes/field-dark-360.png) | [Pass](themes/field-dark-768.png) | [13,059 differing pixels, 1.28%](themes/field-dark-1280.png) |
| High contrast | [Pass](themes/field-high-contrast-360.png) | [Pass](themes/field-high-contrast-768.png) | [13,118 differing pixels, 1.28%](themes/field-high-contrast-1280.png) |

The page owner approved the P056 visuals on 2026-12-04, including the three desktop differences. All nine approved theme captures are now the Field Home snapshot references. All nine comparisons passed against the approved files.
