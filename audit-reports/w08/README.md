# W08 field records, plant and ready-mix concrete

Local branch `w08/field-validation` starts at W07 candidate `507de4df`. This includes merged W04 and the W06 and W07 review branches. Compare `git diff 507de4df 7c40a98c` for the implementation. The audit catalogue assigns M14, M17 and M20. We used the W05 handover format because the separate prompt contract, Prompt Index and execution guide were unavailable.

| Reconciliation | Before | Fixed control |
|---|---|---|
| Net cement variance (two batches over their approved mix by 34 kg and 3.4 kg) | The consumption API returned 37,400 kg. | The report and CSV show 37.4 kg. |
| Plant manager's material consumption report | The existing browser check verified that the report had a row. | An approved 8 m³ mix at 340 kg/m³ gives 2,720 kg theoretical. A 2,790 kg weighment yields a flagged 70 kg excess. |

The fix converts the accumulated difference in thousandths of a kilogram once. The browser fixture also follows requisition approval, scheduling, batching, dispatch of 6 m³, return of 0.5 m³ and approval of the net 5.5 m³ ticket. The plant log scenario verifies meter readings and a required photograph before the second supervisor and site engineer approve. The daily progress report scenario exercises photo submission, approval, offline queuing and sync.

## Evidence and review

The original fixture identifiers are in [fixtures.txt](fixtures.txt). Browser runs used synthetic companies on desktop (1280 × 800) and touch mobile (360 × 740). The API fixtures used in-memory SQLite. Both browser databases and all mutable runtime files lived in disposable directories under /tmp. Revert 7c40a98c to roll back the fix. Review the corrected material usage before accepting W08 as the base for W09.

| Role or workflow | Desktop | Mobile |
|---|---|---|
| Site engineer, daily progress report queued offline | [desktop](screens/site-dpr-desktop-11-entry-offline.png) | [mobile](screens/site-dpr-mobile-11-entry-offline.png) |
| Plant supervisor, approved plant log | [desktop](screens/plant-log-desktop-3-log.png) | [mobile](screens/plant-log-mobile-3-log.png) |
| Plant manager, material consumption after dispatch and receipt | [desktop](screens/rmc-production-desktop-8-consumption.png) | [mobile](screens/rmc-production-mobile-8-consumption.png) |

The six-module run passed 197 tests and retained one existing TODO, D-951. The subsequent D-951 fix verifies posting an approved fuel issue to the project actual-cost ledger and site cost control, including amendment and reapproval. The stock and tank reconciliation tests passed. The final five RMC API tests and eight W08 desktop/mobile scenarios passed. Production build, typecheck, route validation (5,327 routes) and scoped lint passed. The early API and browser assertions reproduced the units defect on the original server. Fresh server runs verified the fix on both devices.

## D-951 follow-up

The regression initially found zero project actuals for 80 litres approved at ₹90 per litre. With the fix, the project ledger and site cost control both showed ₹7,200. Reopening the issue reversed the actual. Independently approving the amended 60 litres produced ₹5,400 and linked the new approval to the original. Redelivery of the original event preserved the corrected total.

All 54 tests across plant fuel, budget checks, site control and the five workflow suites passed with zero TODOs. TypeScript, scoped ESLint, the defect register check and validation of all 5,327 routes passed. Historical issues may already have manual postings. The [fuel thread handover](../../docs/erp/threads/API_THREADS.md) includes a read-only reconciliation query.
