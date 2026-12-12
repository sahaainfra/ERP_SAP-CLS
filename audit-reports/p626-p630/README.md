# P626–P630 · Subcontractor measurement and bills, vendor invoice queue and registration

**Module and wave:** W10 / M-BILL (Discovery parts 22.05 and 22.06).

**Acceptance roles:**

- QS: records and verifies measurements, prepares subcontractor bills, and exports both.
- SE: records and cancels measurements; no export.
- SUBCO: records and signs measurements; no export.
- PM: reads; exports measurements and bills; reads the invoice queue without export.
- FINEX: registers vendor invoices and exports the queue.
- ACCMGR, CFO, PD: read; export bills and the invoice queue.
- DIR: reads everything without export.
- COMMGR and QS: no vendor invoice access (the invoice hub only).
- QCE: no access on every route.

No role was given new access. Pages now hide what the role's grants already refused. No endpoint was added.

**Data:** synthetic, from `subWorld` in `e2e/ctr-fixture.js`. It has:

- A subcontractor with three live work orders on project A, each with one item of 100 cum at Rs 800.
- WO-1: 60 cum measured by the SE, signed by the subcontractor and verified by the QS, then billed as SB-1 (Rs 48,000 of work; retention, security deposit, TDS and cess of Rs 5,040; GST; net Rs 51,600) and approved by SE, QS and PM. A second measurement of 10 cum is still recorded.
- WO-2: 40 cum verified and not billed. WO-3: nothing measured.
- A cement order of 200 bags at Rs 400 with 100 bags received and accepted. Invoice 1 (50 bags) is approved by ACCMGR. Invoice 2 (10 bags at Rs 450, above the order rate) is blocked.
- Project B with nothing, and a separate empty company for the no-data views.

The masters (partners, work orders, order, goods received) are written straight to the database. Measurements, signatures, verification, the bill, the invoices and their approvals go through the API as the people who may make them.

**Sizes:** desktop 1280×800, tablet 768×1024 and phone 360×740, in the role shell.

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's form and list report defaults. `baseline/` holds each route before the change (`e2e/bill-baseline-p626.spec.js`, run on the original code) and `result/` holds it after (`e2e/bill-sub-p626.spec.js`).

| Route | Brief | Permission · flag | Floorplan | Outcome | Result |
|---|---|---|---|---|---|
| `/bill/sub-measure` | P626 | `bill.sub_measure.view` · `ff.bill.p2205` | List report | Record shows only with `bill.sub_measure.create`; before, every reader saw it. Export shows only with `bill.sub_measure.export`; before, SE, SUBCO, DIR and others saw it. The Work order and Line columns were blank and are now filled. The search, sort, page and filters are kept in the address, so Back and reload keep them. The export is the list as shown, every row, within both grants and behind the flag. The record form is checked on submit: work order, item, description, quantity or dimensions, deduction, and the room left on the item ("Only 30 cum is left"); the values stay. Save is enabled. Cancelling a measurement asks why on the page (at least 5 characters); before, it opened a browser prompt. A missing measurement says so with a link back; before, it said "You do not have access". No work order shows a message on the form. | Pass |
| `/bill/sub-bills` | P627 | `bill.sub_bill.view` · `ff.bill.p2205` | List report | Prepare shows only with `bill.sub_bill.create` (the QS); before, every reader saw it. Export shows only with `bill.sub_bill.export`; before, SE, SUBCO and DIR saw it. The Work order, Deductions and Compliance columns were blank and are now filled; Compliance is a choice of Complete or On hold. The list keeps its state in the address and Back keeps the search. The export keeps the search ("1 row(s)") and is every row within both grants. A missing bill says so. The record's tables are labelled regions with captions. | Pass |
| `/bill/sub-bill-new` | P628 | `bill.sub_bill.create` · `ff.bill.p2205` | Form | Save is enabled. A missing work order, a period that ends before it starts, and a typed recovery without amount or reason give a summary, a message on each field, and focus on the first; the values stay. Each recovery's fields and its Remove button are named with its number. A valid bill of WO-2 saves as a draft of Rs 32,000. A second bill of WO-2 while the draft is open is refused by the server and said on the page, with the values kept. A failed read of the options shows Retry and recovers. PD is refused. With no work order the form says so. | Pass |
| `/bill/vendor-invoices` | P629 | `bill.vendor_invoice.view` · `ff.bill.p2206` | List report | The queue was a hand-built table of the first 100 invoices with no paging, no export, and its tab and search lost on reload. It is now the shared list: every row, paging, sort, columns, views, the Age column, and an export of what it shows. The quick queues (All, Blocked, In approval, Matched, Approved) set the list's own filters in the address, so they survive reload and Back and narrow the export. Register shows only with `bill.vendor_invoice.create` (FINEX); before, PM, DIR, PD, ACCMGR and CFO saw it. Export shows only with `bill.vendor_invoice.export`. A missing invoice says so. COMMGR, QS and QCE are refused. | Pass |
| `/bill/vendor-invoice-new` | P630 | `bill.vendor_invoice.create` · `ff.bill.p2206` | Form | Save is enabled; before, it stayed disabled without saying why, including for a duplicate. The form is checked on submit: vendor, the purchase order (or service entry or hire bill), invoice number, date, GSTIN format, IRN format, declared total, and at least one ticked line with quantity and rate. A duplicate found by the live match is said on the invoice number. Each line's checkbox, quantity, rate and GST % is named with its line number; the checkbox has a 44 px target. A matched invoice of 20 bags saves at Rs 9,440. The same invoice number again through the API is refused with 409. A failed read of the options shows Retry and recovers. ACCMGR is refused. With nothing to invoice the form says so. | Pass |

Every route also passes `e2e/ctr-route-access.spec.js` at three sizes (QS on P626–P628, FINEX on P629–P630). That covers:

- QCE refused by direct link and by the menu
- the role reaching the route from the menu and by address
- recovery with Retry after an aborted read
- no sideways scroll
- 44 px targets
- axe (WCAG 2.1 AA)
- the flag turned off hides both the page and its menu entry

The earlier specs `e2e/bill-sub.spec.js` and `e2e/bill-vinv.spec.js` still pass. The vendor invoice one now clicks Save on a duplicate and expects the error on the invoice number, instead of a disabled button.

## Defects fixed

1. **Exports capped at 100 rows.** The subcontractor measurement, subcontractor bill and vendor invoice list exports read one page of 100 rows, without the flag. They now use the register export: every filtered row, within both the view and export grants. They are behind `ff.bill.p2205` and `ff.bill.p2206` and audited (`tests/bill-p626.test.js`).
2. **Blank list columns.** The rows carried `woNo`, `lineNo`, `deductionsTotal` and `complianceOk` where the list asked for `wo`, `line`, `deductions` and `compliance`. The vendor invoice list asked for `blocked` as a number. The rows now carry the list's keys, and Compliance and Payment are enumerations.
3. **Actions shown without the grant.** Record, Prepare and Register were shown to every reader, and Export to roles without the export grant. All of these failed on the server.
4. **Silent disabled buttons.** The measurement, signature, bill and invoice forms stayed disabled without saying why. They now check on submit.
5. **Server field errors never shown on the fields.** The forms passed `error.fields.x` (a string) where `Field` expects the error object, and most inputs had no `name`.
6. **A browser prompt** asked why a measurement was cancelled.
7. **A missing record** said "You do not have access" on all three record views.
8. **The invoice queue** lost its tab and search on reload and showed at most 100 invoices.

## Next dependency

P631 onward (`/bill/invoice-hub` under `ff.bill.p2206`, then retention, advances and releases under `ff.bill.p2207`). The `bill.advances`, `bill.cvr` and `bill.releases` exports are still capped at 100 rows without their flag, and should be fixed with those routes. The `dependency-review` CI job still needs the dependency graph switched on in the repository's security settings.
