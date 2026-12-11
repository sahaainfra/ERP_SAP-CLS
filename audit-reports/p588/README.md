# P588 Delivery Tickets

Route `/rmc/delivery-tickets` · Branch `p588-rmc-delivery-tickets` · Baseline `3611dd97` · Implementation `d621b2f9`

The baseline register lost its search on Back, sorted cubic metres as text and left the truck column blank. The direct CSV endpoint exported the first 100 tickets irrespective of filters or selection. The register now uses the shared list-report navigation and export contracts and shows actions for the signed-in user’s permissions.

| Check | Expected result | Outcome |
|---|---|---|
| Menu and direct link | Plant manager and QA can open the register with `rmc.delivery_ticket.view`. A guard is denied. Disabling `ff.rmc.p2002` hides the menu entry and blocks the route. | Pass |
| Ticket actions | Plant operator (PMSUP) can open the dispatch form. QA can read tickets and has neither dispatch nor export access. The receipt link requires receipt permission. | Pass |
| Register navigation | The 2 m³ ticket sorts before the 12 m³ ticket. Opening page 99 returns to the last valid page. Search by truck gives one match, an unknown truck gives zero, Back restores the search and a personal view can be saved. | Pass |
| Export scope | In a 103-record fixture, 102 tickets satisfy the grade filter. Selecting one matching and one nonmatching ticket exports one. A user with company-wide view and project-only export receives only the permitted project. Direct CSV preserves its headers, net quantity, UTF-8 BOM and export audit count. | Pass |
| Files and recovery | Download filtered CSV, XLSX and PDF. Interrupt the ticket print request on tablet, retry from its error state and receive a PDF. | Pass |
| Production and QA | The ticket preserves batch, plant and mix edition through delayed dispatch. A 6 m³ load with 0.50 m³ returned and 0.25 m³ wasted posts 5.25 m³ to the pour card. Production tests cover receipt, approval and traceability to 7- and 28-day cube results. | Pass |

## Responsive evidence

The synthetic plant-manager fixture contains two dispatched loads, each with its own truck, grade and quantity. The route test checks horizontal overflow, search control height and keyboard focus when closing the phone filter sheet.

| Viewport | Baseline | Result |
|---|---|---|
| Desktop 1280 × 800 | [Before](baseline/desktop.png) | [After](result/desktop.png) |
| Tablet 768 × 1024 | [Before](baseline/tablet.png) | [After](result/tablet.png) |
| Phone 360 × 740 | [Before](baseline/mobile.png) | [After](result/mobile.png) |

The shared prompt contract, M-RMC contract and execution guide were unavailable in the checkout. The repository’s UI V3 list-report floorplan and RMC 20.02 specification guided the work. The brief identifies no approved page-and-device reference. On 11 December 2026, the requester approved the P588 desktop, tablet and phone layouts on behalf of CLS.

## Verification

The production build, typecheck and scoped ESLint passed. The first combined export test exceeded the test server’s rate limit. Each register now runs with its own fixture and the application’s normal rate limit.

All 18 RMC API tests and 13 browser tests passed. Playwright skipped one duplicate P584–P586 tablet case in the mobile project. P588 ran at all three viewports.
