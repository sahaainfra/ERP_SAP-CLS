# P578 · Camps, Rooms and Assets

The register at `/hse/camp-setup` requires `hse.camp.view` and the company flag `ff.hse.p1907`. The baseline is `9852c82e457bde4a178c117c06385b0664295337` and the implementation is `564425713378d16b745f014a30aa0dd7a5f9722f`.

| Scenario | Expected behavior |
| --- | --- |
| Site register | The Site column and mobile card display the site code used in the server filter. An empty register shows zero records. With 26 matching camps, opening C-26 from the second sorted page and going Back restores page 2 of 2. Desktop supports named views and the phone filter sheet supports keyboard dismissal. |
| Access | HSEE can open the register through its menu or direct URL and read camp details. HRMGR can create camps and rooms. WSUP can add assets without room-edit permission. GUARD is denied. Disabling the flag removes the menu entry and blocks direct access. |
| Camp registration | Creation options respect the user's project and site permissions. Failed lookups offer retry. An incomplete registration keeps Save disabled. A retry after a lost successful response opens the original camp. |
| Rooms | The manager adds one room with four beds, takes it out of use, and reopens it. Retrying a lost response confirms the same operation. The service suite checks occupied-bed and allocation rules. |
| Assets | The manager can add an asset and retry after a lost response. Only one asset appears. A failed asset lookup offers retry, and recovery shows the saved asset. |

This route uses the shared list-report contracts and the existing camp, room and asset endpoints. It has no registered list export, bulk selection action or approval workflow. Camp occupancy exports and muster PDFs belong to the separate occupancy route.

## Screenshots

The HSEE screenshots show the same synthetic North Camp fixture. The browser captures cover the full page at each viewport.

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet · 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone · 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The supplied brief, W09 handover and CLS list floorplan provided the available acceptance criteria. The separate prompt and module contract files were unavailable. Visual approval of the captures is pending owner review.

## Verification

All 12 camp and ESG service tests passed. The baseline register opened on all three devices. All 15 post-change Chromium cases passed across desktop, tablet and phone, including nine dedicated P578 cases. The production build, TypeScript, targeted ESLint and whitespace checks passed. The preview returned HTTP 200 for the camp setup route.
