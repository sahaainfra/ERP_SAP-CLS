# P575 Guard Roster

The route `/hse/rosters` uses the company rollout `ff.hse.p1906`. Both sets of captures use the security supervisor (SECSUP), the October 1, 2026 fixture and the same Chromium viewports. The pinned baseline was `c1fa55d4602948fa234ad4219eaf8692184edca1`.

| Browser viewport | Before | After |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The daily board shows posts, day and night shifts, required guards, attendance, relievers and gaps from the board API. Site and date apply to the daily board. The monthly register has its own saved views, search, filters, sort and pagination. Board parameters and list state follow the URL and survive browser Back and reload. The board now has a permission-scoped site lookup and recoverable read errors. The original picker depended on roster creation or planning access. Guards can view the board. The new-roster action requires creation permission. HSEE is denied the roster route.

The security supervisor creates and submits a monthly roster, and the security manager approves it. The creation form reuses the request key when retrying the same assignments. The existing record PDF uses the print grant and reports progress or failure. The approved fixture record ROS-BOARD-01 is discoverable through register search. The monthly list has no registered generic export source. The record PDF remains the supported file output.

The implementation follows the repository UI v3 standard, W03 floorplan examples, W09 handover and part 19.06 discovery and completion records. The standalone prompt contract, module contract and execution guide were unavailable. Owner visual approval is pending for all three viewports.

## Verification

Implementation commit `2d5c14893213efd1e916a8044c3618f5ce07de3e` passed the production build, typecheck, ESLint and all 71 HSE service tests. All 12 browser regression scenarios passed across security, camp and ESG. All six final route and workflow scenarios passed on the final build. The route tests checked role menus and direct links, the disabled rollout, touch targets, keyboard focus, overflow, failed reads and empty sites. The roster workflow also covered the record PDF and an interrupted creation followed by replay and approval.

An initial run against the older local checkout timed out opening the security incident register on phone. After synchronization with GitHub, all three pinned baseline capture scenarios passed. The security incident step passed on all three devices in the regression and final runs.
