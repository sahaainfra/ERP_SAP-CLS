# P512 — Replacement Candidates

Route `/plant/replacement` uses `plant.fleet.view` and feature flag `ff.plant.p1707` (enabled in the test fixture). Baseline commit `f186b3e2`. Implementation and test commit `8404e1ea`.

PLANTMGR can view the candidates and export their CSV. PM creates and submits the disposal recommendation for a synthetic 15-year-old excavator with a repair job. PLANTMGR, CFO and DIR approve it in order. The approved recommendation is reopened by its deep link and printed as PDF.

The list reads the replacement candidates and recent disposal recommendations. Selecting a candidate opens its form. The detail view reads the record and its history, and the server supplies the allowed actions at each stage. The form validates the trimmed reason and rupee estimate. A failed save preserves both values. The shared reason panel keeps the fleet service's 1,000-character limit for withdrawal and cancellation.

The browser checks an untouched form, a short reason, a failed write and retry, draft and submitted statuses, all three approvals, the final approved state, the PDF and CSV filenames, an empty fleet, the PLANTMGR menu link and direct access denial for SK. Operators have no separate sign-in in this role model.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The route tests check horizontal overflow and the 44 × 44 CSS pixel minimum for visible controls in the populated form, inside the role shell. Both routes use the server's existing cost, scope and workflow rules.

Visual approval is pending for each device. The attached specification and P510 checkpoint supplied the floorplan guidance. The named prompt contract, module contract and execution guide were unavailable in the repository and attachments. The next dependency is module-owner review of the paired captures.

Automated result: passed on all three viewports. Across both pages, the final Chromium run passed 6 of 6 scenarios. The allocation, capacity and fleet regression run passed 12 of 12, and the four scoped unit and service test files passed 31 of 31. Production build, typecheck and scoped ESLint passed.
