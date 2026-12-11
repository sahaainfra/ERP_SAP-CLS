# P574 Patrol Compliance

The route `/hse/patrol-compliance` uses the company rollout `ff.hse.p1906`. Both sets of captures use the security supervisor (SECSUP), the October 1, 2026 fixture and the same Chromium viewports. The pinned baseline was `c1fa55d4602948fa234ad4219eaf8692184edca1`.

| Browser viewport | Before | After |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The page reads expected, scanned, missed and percentage figures from the existing patrol service as the selected site and dates change. The original picker requested roster creation options or planning options and offered sites unrelated to patrol access. The new read-only site lookup uses the same patrol view permission and project/site scope as the report. Only site IDs, codes and names are returned.

The report retains its default India date and automatic lookup. A missing date, reversed range or range over 62 days now shows a linked validation error. A failed lookup can be retried with the original values. An empty checkpoint list has its own message. The October 1 fixture has four expected scans at North fence, zero scanned, four missed and 0% compliance. HSEE and the security supervisor can open the report. CSUP is denied. Scanning, alerts, printing and approval are outside this read-only route.

The implementation follows the repository UI v3 standard, W03 floorplan examples, W09 handover and part 19.06 discovery and completion records. The standalone prompt contract, module contract and execution guide were unavailable. Owner visual approval is pending for all three viewports.

## Verification

Implementation commit `2d5c14893213efd1e916a8044c3618f5ce07de3e` passed the production build, typecheck, ESLint and all 71 HSE service tests. All 12 browser regression scenarios passed across security, camp and ESG. All six final route and workflow scenarios passed on the final build. The route tests checked role menus and direct links, the disabled rollout, touch targets, keyboard focus, overflow, failed reads and empty sites. The roster workflow also covered the record PDF and an interrupted creation followed by replay and approval.

An initial run against the older local checkout timed out opening the security incident register on phone. After synchronization with GitHub, all three pinned baseline capture scenarios passed. The security incident step passed on all three devices in the regression and final runs.
