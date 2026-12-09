# P511 — Owning and Operating Cost

Route `/plant/owning-cost` uses `plant.fleet.costs` and feature flag `ff.plant.p1707` (enabled in the test fixture). Baseline commit `f186b3e2`. Implementation and test commit `8404e1ea`.

PLANTMGR opens the report, selects a machine, enters an insurance amount, takes a closed-month snapshot and exports the scoped CSV. The synthetic excavator has 32 approved working hours and a closed repair job. A separate company has no equipment.

The report uses the fleet costs query. Selecting a machine reads its cost items. The cost entry, snapshot and export controls each use their existing permission and endpoint. An invalid reporting period keeps the filters available. The machine-specific form validates rupees and effective dates. An omitted end date stays open-ended.

The browser checks an untouched form, a negative amount, keyboard navigation from the error summary to the amount, a failed write and retry, two immediate submissions producing one successful write, and the snapshot success message. It checks the CSV filename, the empty report, recovery after an invalid period, menu visibility and direct access denial for SK. Service tests cover cost components, snapshot posting, re-taking a month and supervisor restrictions.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The route tests check horizontal overflow and the 44 × 44 CSS pixel minimum for visible controls in the populated form, inside the role shell. Both routes use the server's existing cost, scope and workflow rules.

Visual approval is pending for each device. The attached specification and P510 checkpoint supplied the floorplan guidance. The named prompt contract, module contract and execution guide were unavailable in the repository and attachments. The next dependency is module-owner review of the paired captures.

Automated result: passed on all three viewports. Across both pages, the final Chromium run passed 6 of 6 scenarios. The allocation, capacity and fleet regression run passed 12 of 12, and the four scoped unit and service test files passed 31 of 31. Production build, typecheck and scoped ESLint passed.
