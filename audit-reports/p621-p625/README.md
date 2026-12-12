# P621–P625 · Bill abstract, certification, tax invoices and submitted against certified

**Module and wave:** W10 / M-BILL (Discovery parts 22.03 and 22.04).

**Acceptance roles:**

- QS: records certifications and makes tax invoices; prints and exports.
- ACCMGR: approves invoices, records the IRN, and exports.
- CFO: reads, and exports invoices.
- PM: reads, and exports certifications.
- DIR: reads without export.
- QCE: no access on every route.

No role was given new access. Pages now hide what the role's grants already refused. The one new endpoint, `GET /bill/cert-analysis/projects`, needs the same `bill.certification.view` as the page.

**Data:** synthetic, from `certWorld` in `e2e/ctr-fixture.js`. It has:

- RA-1, Rs 4,20,000 of work: 20 cum RCC at Rs 6,000 and 5 MT steel at Rs 60,000, CGST and SGST at 9% each, retention 5% and TDS 2%. The client certified it at Rs 4,08,000, 2 cum short with the difference carried forward, and it is approved.
- RA-2, Rs 1,80,000, sent and waiting for certification.
- A draft tax invoice on the certification.
- The company's own GSTIN.
- Project B, with nothing billed, for the no-data state.

The bills are written straight to the database as approved and sent; the measurement and approval path is covered by P616–P620. The certification and the invoice are made through the API by the QS.

**Sizes:** desktop 1280×800, tablet 768×1024 and phone 360×740, in the role shell.

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's form, list report and report defaults. `baseline/` holds each route before the change (`e2e/bill-baseline-p621.spec.js`, run on the original code) and `result/` holds it after (`e2e/bill-cert-p621.spec.js`).

| Route | Brief | Permission · flag | Floorplan | Outcome | Result |
|---|---|---|---|---|---|
| `/bill/client-bill-abstract` | P621 | `bill.client_bill.view` · `ff.bill.p2203` | Report | The totals reconcile with the bill: items Rs 1,20,000 and Rs 3,00,000, gross Rs 4,20,000, CGST and SGST Rs 37,800 each, GST Rs 75,600, deductions Rs 29,400, net Rs 4,66,200. A scope line gives the status, the client state, the period, the item count and the units. A failed PDF download is said in the page and the button recovers; the PDF then downloads. The PDF shows only with `bill.client_bill.print`. A missing bill now says "Bill not found" with a link to the list; before, it said "You do not have access". The tables are labelled regions with captions. DIR reads and prints; QCE is refused. | Pass |
| `/bill/certification-new` | P622 | `bill.certification.create` · `ff.bill.p2204` | Form | The bill from `?billId=` is kept. Save is enabled. A missing certificate number, a quantity above what was submitted, and a changed quantity without its reason give a summary, a message on the field or row, and focus on the first; the values stay. The same applies to deductions, added deductions and escalation. Added deductions now have a named Remove. A valid certification saves, with the preview and the record agreeing at Rs 1,74,000. A certified bill is not offered again, and the server refuses a second certification of it. PM is refused. | Pass |
| `/bill/certifications` | P623 | `bill.certification.view` · `ff.bill.p2204` | List report | Record shows only with `bill.certification.create`; before, every reader saw it. Export shows only with `bill.certification.export`; before, DIR and CFO saw it. The export is the list as shown (its search, every row and not the first 100), within the view and export grants and behind the flag. The list state is in the address, so Back keeps the search. | Pass |
| `/bill/tax-invoices` | P624 | `bill.tax_invoice.view` · `ff.bill.p2204` | List report | Make shows only with `bill.tax_invoice.create`; before, every reader saw it. Export shows only with `bill.tax_invoice.export`; before, PM and DIR saw it. The export is the filtered list, every row, within both grants and behind the flag. The new invoice form is checked on submit: the source, both GSTINs (the format is checked here; the server still checks they belong to the company and the client) and the SAC. The IRN form is checked too (64 hexadecimal characters, the acknowledgement number and date); before, both Saves stayed disabled without saying why. The accounts manager records the IRN and the invoice gets its gapless number. | Pass |
| `/bill/cert-analysis` | P625 | `bill.certification.view` · `ff.bill.p2204` | Form | The CFO now reads the analysis; before, the page loaded its projects from the quantity reconciliation and refused them. The project and "only bills with a difference" are kept in the address through reload; before, both were lost. The totals reconcile: 2 bills, 1 certified, 1 waiting, Rs 6,00,000 submitted, Rs 4,08,000 certified, Rs 12,000 disputed. A scope line names the project. Project B shows the empty state. A failed read of the projects shows Retry and recovers. The bar is hidden from screen readers and the percent stays as text. | Pass |

Every route also passes `e2e/ctr-route-access.spec.js` at three sizes. That covers:

- QCE refused by direct link and by the menu
- QS reaching the route from the menu and by address
- recovery with Retry after an aborted read
- no sideways scroll
- 44 px targets
- axe (WCAG 2.1 AA)
- the flag turned off hides both the page and its menu entry

## Defects fixed

1. **Exports capped at 100 rows.** The certification and tax invoice list exports read one page of 100 rows, without the flag. They now use the register export: every filtered row, within both the view and export grants. They are behind `ff.bill.p2204` and audited (`tests/bill-p621.test.js`).
2. **Submitted vs Certified refused the CFO (P625).** The CFO holds `bill.certification.view` but not `bill.qty_recon.view`, and the page depended on `ff.bill.p2202` as well. The new `GET /bill/cert-analysis/projects` needs only the view grant. It is declared in the route policy and the OpenAPI file, and it is behind `ff.bill.p2204`.
3. **Actions shown without the grant.** Record certification and Make invoice were shown to every reader, and Export to DIR, CFO and PM, depending on the register. All of these failed on the server.
4. **Silent disabled buttons.** The certification, invoice and IRN forms stayed disabled without saying why. They now check on submit.
5. **Server field errors never shown on the fields.** The forms passed `error.fields.x` (a string) where `Field` expects the error object.
6. **A missing bill on the abstract** said "You do not have access".
7. **Filters lost on reload** on the analysis.

## Next dependency

P626 onward (subcontractor measurement and bills, `ff.bill.p2205`) follow the same patterns. The `dependency-review` CI job still needs the dependency graph switched on in the repository's security settings.
