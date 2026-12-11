# P570 · Emission Factors

Route `/hse/emission-factors` uses the CLS list report. Both the menu and direct link require `hse.esg.view` and feature flag `ff.hse.p1905`. Baseline `eac13164407aa8367e9cd366194ce7ba9a653588` includes the carbon and consent work. Implementation `b44de0bacee4a9b15eb1b58ecc69b6f2e2b1e5aa`.

| Check | Expected result |
| --- | --- |
| Values and dates | A synthetic electricity factor of 0.823 kgCO2e/kWh appears at full precision and matches the numeric filter 0.823. The Effective from column shows 01-Jan-2025. The Version column identifies the factor revision. |
| Version history | Activation and retirement advance the edit counter to 3 while the first factor revision remains 1. The service suite checks that emission calculations use the factor effective in each month. |
| Permissions | HSEE can record a draft. HSEO can activate another user's draft and retire an active factor. An officer's own draft has no activation action. SE can view. CSUP is denied and has no menu entry. Disabling the flag removes the engineer's entry and blocks the direct link. |
| Interrupted requests | After the server commits a save or activation, the browser simulates a lost response. Retry confirms the same operation. The form retains its value and only one revision is recorded. |
| Register navigation | With 26 electricity revisions, page 2 sorted by version shows revision 26. Back restores the page. Desktop saves a named view. On phone the filter sheet takes focus and closes with Escape. |
| Screen and keyboard | The disclosure responds to Enter, its target is at least 44 px high, phone cards label their values, and the register fits each test viewport. |

The route exposes creation, activation and retirement. The shared register has no row-detail URL, bulk action or registered list export. The existing server-side permission, audit and factor-activation event paths handle writes.

## Browser captures

Each HSEE capture uses one draft electricity factor in the company register. Images show the full page.

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet · 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone · 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The named prompt and M-HSE contract files were unavailable in the checkout and attachments. The supplied brief and the registered CLS list floorplan were used for this checkpoint. Visual approval is pending HSE owner review of the captures.

## Execution result

All checks above passed. Three baseline captures and all 15 post-change browser scenarios passed across the three viewports. Ten ESG and camp service tests passed. The production build, TypeScript and targeted ESLint checks passed. The running ERP preview returned HTTP 200 for the registered route.
