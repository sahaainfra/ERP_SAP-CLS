# P581 · Camp mess and recovery

The acceptance route is `/hse/camp-mess`, with role `HSEE`, permission `hse.camp_meal.view` and company flag `ff.hse.p1907`. The authorized role opened the menu entry and direct link. The denied-role and disabled-flag scenarios checked both entry points.

The HSE engineer sees River camp with eight lunches planned and seven served. The engineer can change the month, reload the address and see an empty earlier month. The site supervisor can record dinner. When the server saves it but the acknowledgement is lost, retrying reuses the original request key. The report shows 18 meals served across lunch and dinner.

The monthly report aggregates every matching meal in the user's scope, with charges summed in paise before conversion. The 504-meal regression reconciles 630 rupees in charges with 525 pending. Recovery list filters compare amounts in rupees. The existing camp suite exercises recovery approval and the camp workflow. Record printing uses the existing authorized PDF action.

## Chromium evidence

| Viewport | Baseline | Verified build | Result |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) | Pass |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) | Pass |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) | Pass |

Baseline `8200b2e023bc94dad7fd9d5ab856c01e4219a678`. Verified revision `748258cbfbfc9b7abc563caf58cf72f2ec248ce2`.

The combined run passed 30 Chromium cases across these three routes and the camp, ESG, security, batching and costing workflows. The HSE and RMC service run passed 92 tests. A final rerun of the three directly affected service suites passed 22 tests. The production build, TypeScript, ESLint and diff checks passed.

The supplied brief and the repository floorplan and handover guided review. The separate prompt contract and execution guide were unavailable in this checkout. Visual approval is pending the module owner's review of these captures.
