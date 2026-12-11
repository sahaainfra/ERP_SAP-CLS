# P587 Batch Records

Route `/rmc/batches` on `p587-rmc-batches`. Reviewed against baseline `fb46704c`. Implementation `ea9632df`. The checkpoint also contains the delayed-dispatch regression assertion.

| Check | Expected and observed | Result |
|---|---|---|
| Operator (PMSUP) | Menu and direct route open the register. Record batch opens the form. A failed options request offers Retry and the form recovers. | Pass |
| QA (QCE) | Menu and direct route open the register. Recording is hidden and the new-record URL shows the permission state. | Pass |
| Restricted role (GUARD) | The menu omits Batch Records and a direct visit shows the permission state. | Pass |
| Feature disabled | Switching off company flag `ff.rmc.p2002` removes the menu entry and produces the disabled state on direct navigation. | Pass |
| Register | Two M25 records sort numerically (2 before 12 m³). An out-of-range page returns to the last valid page. Search produces zero and one match. Back restores the searched result and a personal view can be saved. | Pass |
| Record detail | The same approved mix code and edition are shown in list and detail. Variance displays in the column’s declared basis points. A later tolerance change preserves each newly recorded material’s flag. | Pass |
| Production and QA | The production API tests verify silo deductions, duplicate references, cancellation, delayed dispatch with batch/plant/mix provenance, and tracing a batch to cube results. On a 6 m³ ticket, 0.50 m³ returned and 0.25 m³ wasted reconcile to 5.25 m³ on the pour card. | Pass |

The route uses `rmc.batch.view`, with separate permissions for recording and cancellation. The configured register has no export source, print, approval or bulk action. The consumption report linked from the register has its own export permission. The server’s recorded batch flag remains authoritative. For historical rows without a saved tolerance, the detail view retains its previous per-material calculation using the configured tolerance.

## Browser evidence

Captures use synthetic records in the plant operator shell. The route checks cover phone filter-sheet keyboard focus and Escape, search control height and page overflow.

| Viewport | Baseline | Result |
|---|---|---|
| Desktop 1280 × 800 | [Before](baseline/desktop.png) | [After](result/desktop.png) |
| Tablet 768 × 1024 | [Before](baseline/tablet.png) | [After](result/tablet.png) |
| Phone 360 × 740 | [Before](baseline/mobile.png) | [After](result/mobile.png) |

The shared prompt contract, M-RMC contract and execution guide were unavailable in this checkout. The list-report floorplan in the UI V3 design and mobile standard and the repository’s part 20.02 specifications supplied the reference. On 11 December 2026, the requester approved the P587 desktop, tablet and phone layouts on behalf of CLS.

## Verification

The production build, scoped ESLint and typecheck passed. All 16 RMC API tests passed. The delayed-dispatch assertion also passed in a separate focused run. An initial phone assertion expected only the batch number in a card link. The corrected assertion accommodates the card’s labeled fields.

The full RMC browser run passed 11 tests across desktop, tablet and phone. Playwright skipped the duplicate P584–P586 tablet case in the mobile project. Both P587 browser tests passed, including the tablet viewport exercised inside the desktop project.
