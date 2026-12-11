# RMC acceptance report for P584–P586

Baseline `70d4bb74`. Implementation `457b8b79` on `p584-p586-rmc`.

| Route | Access and feature flag | Expected behavior verified | Result |
|---|---|---|---|
| P584 `/rmc/mix-designs` | `rmc.mix_design.view`, `ff.rmc.p2001` | Plant manager opens designs and exports within scope. QA can view and participate in quality approval. Register filters, selection, sorting and mix edition carry through to output. | Pass |
| P585 `/rmc/requisitions` | `rmc.requisition.view`, `ff.rmc.p2002` | Site engineer raises, construction manager approves and plant manager schedules against an approved mix. QA can view. Retrying a lost scheduling response preserves the original action. | Pass |
| P586 `/rmc/production` | `rmc.requisition.view`, `ff.rmc.p2002` | Plant manager and QA can open the board. Its date survives a failed load, retry and navigation back from the requisition. Scheduling occurs on the requisition. | Pass |

The role-aware menu and direct routes were exercised with permitted users, a guard without access, and disabled flags. Register exports were checked with 103 seeded records, including a 102-row filtered result, selected rows, and a user with company-wide view and project-only export. The dispatch scenario reconciled 8 m³ batched, 6 m³ ticketed and 0.5 m³ returned for 5.5 m³ net delivered. Standard RMC tests also exercised tolerance, plant and mix provenance, waste and cube traceability.

## Verification

Production build, scoped ESLint and typecheck passed. All 16 RMC API tests passed. Nine RMC browser tests passed. The duplicate tablet case in the mobile project was intentionally skipped because the desktop project already runs the dedicated tablet viewport. During verification, the new audit assertion was corrected to use the actor field and the existing consumption assertion was updated to recognize the phone label.

## Visual evidence

Full-page captures use synthetic plant-manager records. The dimensions below are browser viewports.

| Route | Viewport | Baseline | Result |
|---|---|---|---|
| Mix Designs | desktop 1280 × 800 | [Before](baseline/desktop-mix.png) | [After](result/desktop-mix.png) |
| Mix Designs | tablet 768 × 1024 | [Before](baseline/tablet-mix.png) | [After](result/tablet-mix.png) |
| Mix Designs | mobile 360 × 740 | [Before](baseline/mobile-mix.png) | [After](result/mobile-mix.png) |
| Concrete Requisitions | desktop 1280 × 800 | [Before](baseline/desktop-req.png) | [After](result/desktop-req.png) |
| Concrete Requisitions | tablet 768 × 1024 | [Before](baseline/tablet-req.png) | [After](result/tablet-req.png) |
| Concrete Requisitions | mobile 360 × 740 | [Before](baseline/mobile-req.png) | [After](result/mobile-req.png) |
| Production Schedule | desktop 1280 × 800 | [Before](baseline/desktop-board.png) | [After](result/desktop-board.png) |
| Production Schedule | tablet 768 × 1024 | [Before](baseline/tablet-board.png) | [After](result/tablet-board.png) |
| Production Schedule | mobile 360 × 740 | [Before](baseline/mobile-board.png) | [After](result/mobile-board.png) |

## Owner checkpoint

CLS visual approval is pending for all three routes. The briefs identify no approved page-and-device reference. The shared prompt contract, M-RMC contract and execution guide were unavailable in the checkout. The implementation used the repository’s W03 floorplans and RMC 20.01 and 20.02 specifications. The next dependency is the CLS owner’s review of the nine screenshot pairs.
