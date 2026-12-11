# P572 · Visitors

The register at `/hse/visitors` requires `hse.visitor.view` and company flag `ff.hse.p1906`. Baseline `9cc059f3` includes the P571 gate. The implementation is `c32dadc4`. The fixture uses an HSE engineer as the host and a security supervisor for exports.

| Scenario | Expected outcome |
| --- | --- |
| Register | HSEE and CSUP can open the register. HSEE can approve a visitor assigned to that host. A user with view access alone cannot open the gate or export. |
| Search and paging | A search can return zero or one visitor. A second fixture returns 26 deliveries. The second page sorted by visit number contains only PAGE-26. Back restores that page and Next is disabled. Desktop can save the filtered view. |
| Approval and badge | A lost approval response can be retried. The visit becomes Approved and its authenticated QR image loads. A security manager cannot approve or decline a pending visitor they registered for another host. |
| Export | An authorized security supervisor can download CSV, XLSX and PDF. Selected CSV contains only the chosen visit and retains the original eight columns. The 105-record service fixture finds 104 filtered visits across two pages. Selecting two IDs, one outside the filter, exports one record. |
| Project and role scope | The service fixture combines company-wide view with export access for one project. Export includes only that project's visit. A user without export permission receives 403. SUBCO cannot enter from the menu or direct link. Disabling the flag blocks both entry points. |

The same register columns supply the displayed site and expected date and the tabular export. The module CSV preserves its existing column names, order, date values, state labels, filename and audit count. QR badge tokens, phone numbers and ID references are outside these export columns.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The W03 list pilot, W09 handover, and part 19.06 discovery and completion records provided the available contracts. The separate prompt contract and execution guide were unavailable. Visual approval awaits the CLS page owner.

## Verification

All three baseline browser scenarios passed. The production build, TypeScript, ESLint and all 71 HSE service tests passed. The final security suite passed all six cases, including the visitor export grant and scan rollback checks. All 21 browser regression scenarios passed, followed by all 15 final route checks across desktop, tablet and phone. Both routes returned HTTP 200 on the private preview.
