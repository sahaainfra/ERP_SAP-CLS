# P554 Permit Types

Route `/hse/permit-types` uses the W09 / M-HSE List Report. The baseline is `5e0a1983eaf828a9cbf8d59b3584e3d12df8ebe6`. Both sets of captures show HSEE viewing the same two synthetic permit types with `ff.hse.p1902` enabled.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

HSEE can open the menu entry and read permit types with `hse.permit_type.view`. The baseline exposed the creation panel to HSEE and left the risk column blank. The updated list shows risk and limits the form to callers with `hse.permit_type.create`, including HSEO. CSUP cannot see the menu entry or open a record by URL. Turning the flag off hides the entry and blocks the route for HSEE.

The existing record URL now displays the permit type and its requirements through the existing detail API. Browser Back restores search, filters, sorting and pagination. The browser fixture checks an empty result, a 27-record filtered result with two rows on its final page, saved views, a 44-pixel record link, mobile filter-sheet focus and horizontal overflow. The list has no registered export or bulk action.

The create form preserves entered requirements during lookup and save failures. The browser fixture exercises a failed options request, server-side gas validation and a lost response after a successful write. Replaying the same request must create exactly one record with its selected gas.

The named prompt contract, module contract, standalone floorplan and execution guide were unavailable in the checkout. The shared ListReport and repository UI v3 standard supplied the floorplan defaults. On 11 December 2026, the requester approved the P554 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation and regression tests are in `dae3e5f88c89e20a9347d342cbb0801a2636f387`. Both P554 browser scenarios passed on desktop, tablet and phone. All 15 related browser cases and 32 HSE service tests passed, along with the production build, TypeScript check and changed-file ESLint. An initial connectivity test ended its simulated outage before the client exhausted its automatic read retries. The corrected fixture waits for the visible failure before restoring the connection.
