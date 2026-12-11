# P583 · Batching plants

The acceptance route is `/rmc/plants`, with role `QCE`, permission `rmc.plant.view` and company flag `ff.rmc.p2001`. The authorized role opened the menu entry and direct link. The denied-role and disabled-flag scenarios checked both entry points.

The QA engineer sees River plant, a 60.5 m³/h draft, and is denied direct plant creation. The plant manager can create and maintain the plant, export the filtered register and print the plant PDF. Opening the record and going Back restores the search. The desktop case saves a named view. The phone case checks keyboard focus and Escape in the filter sheet.

A 102-plant service fixture checks the second page, fractional capacity, record selection and the intersection of read and export scopes. The CSV retains its eight columns and BOM. Browser checks verify CSV content, spreadsheet and PDF file signatures, result counts and the record print. The original phone run found an export menu outside the viewport. The final run exercises downloads above phone navigation.

The plant suites also cover silo levels, calibration, approved amendments, mix proportions and tolerance, batching, dispatch quantities, returns and waste, cube provenance and costing.

## Chromium evidence

| Viewport | Baseline | Verified build | Result |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) | Pass |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) | Pass |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) | Pass |

Baseline `8200b2e023bc94dad7fd9d5ab856c01e4219a678`. Verified revision `748258cbfbfc9b7abc563caf58cf72f2ec248ce2`.

The combined run passed 30 Chromium cases across these three routes and the camp, ESG, security, batching and costing workflows. The HSE and RMC service run passed 92 tests. A final rerun of the three directly affected service suites passed 22 tests. The production build, TypeScript, ESLint and diff checks passed.

The supplied brief and the repository floorplan and handover guided review. The separate prompt contract and execution guide were unavailable in this checkout. Visual approval is pending the module owner's review of these captures.
