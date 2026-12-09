# P514–P516 route acceptance

Baseline `169dabbb46b29ff95379e0d9e58c261ae08ff527`. Implementation `02a63180ba8b547151c24385e17261176a034b72` and export layout fixes `47df154bdf07a9e62645421b69390bb080b266d2` and `c1841da22644bec107749bfab4c08dcc9d538c26`. The attachments, checked-in CLS components, List Report architecture, and module documentation guided the work. The named prompt contract, wave contracts, floorplans, and execution guide were unavailable in the checkout. Visual approval is pending for all three routes. [Plant capacity and planning](../../docs/erp/COMPLETION/17.08.md) · [ITPs and inspections](../../docs/erp/COMPLETION/18.01.md)

| Route | Acceptance role | Route permission | Enabled flag |
| --- | --- | --- | --- |
| `/plant/shortage-surplus` | PLANTMGR | `plant.capacity.view` | `ff.plant.p1708` |
| `/plant/resource-plans` | PLANTMGR | `plant.resource_plan.view` | `ff.plant.p1708` |
| `/qa/itps` | QCMGR, with QCE creating and applying the ITP | `qa.itp.view` | `ff.qa.p1801` |

## Expected results

- **P514.** The Mason fixture shows 48 person-weeks of shortage and 96 person-weeks of surplus across eight Mondays. The CSV carries eight shortage rows with demand 10, supply 4, shortage 6, and surplus elsewhere 12. The four-week filter shows 24 person-weeks of shortage after retry. An empty fleet uses machine-week units. A second company sees empty reports. The shortage region is keyboard-focusable and the report fits the viewport.
- **P515.** Search changes the result count and Back restores the filtered list after opening the plan. The phone shows cards and a filter sheet. A six-mason move relieves the synthetic shortage and follows the four approval steps before raising the existing requests. The approved plan downloads as a PDF. AUD can read the list and SK is denied at the route. Week selection uses the existing capacity rules.
- **P516.** QCE creates a HOLD step and a WITNESS step. QCMGR approves the ITP, which QCE applies to a project activity. The ITP library restores search on Back and the phone filter sheet returns keyboard focus when dismissed. The filtered CSV and the library CSV include the controlled ITP. The library export can be retried after an interrupted download. SK can read the library but sees the permission state at the create and edit links. CFO lacks the library menu entry and gets the permission state at the direct route.

## Follow-up for the module owner

Resource Plans has a per-plan PDF and a List Report export reference. Its list has no registered export source. A future filtered-list export needs its own acceptance for formats, matching row counts, selection, audit records, the existing `plant.resource_plan.export` permission, feature flag, and company isolation.

## Verification

The 19 plant and QA service tests passed. The allocation, capacity, and QA dashboard browser workflows passed in all three viewports. The ITP workflow passed in all three viewports on the final build. Its initial phone run exposed a filtered export menu that opened outside the viewport. An open-menu check also exposed horizontal overflow at tablet width. The ITP menus now expand in the list at every size. The workflow verifies a 44 px CSV button, viewport fit, and download contents in each viewport. The capacity report uses the shared phone breakpoint and the design-token checks passed. The production build, type check, installable app check, and bundle budget passed.

| Chromium viewport | P514 Shortage and Surplus | P515 Resource Plans | P516 ITP Library |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](p514-before-1280.png) · [After](p514-after-1280.png) | [Before](p515-before-1280.png) · [After](p515-after-1280.png) | [Before](p516-before-1280.png) · [After](p516-after-1280.png) |
| Tablet 768 × 1024 | [Before](p514-before-768.png) · [After](p514-after-768.png) | [Before](p515-before-768.png) · [After](p515-after-768.png) | [Before](p516-before-768.png) · [After](p516-after-768.png) |
| Phone 360 × 740 | [Before](p514-before-360.png) · [After](p514-after-360.png) | [Before](p515-before-360.png) · [After](p515-after-360.png) | [Before](p516-before-360.png) · [After](p516-after-360.png) |
