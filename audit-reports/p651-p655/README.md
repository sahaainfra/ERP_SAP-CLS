# P651–P655 Debit notes, payables, payment proposals, payments and bank accounts

Five routes, one reviewed diff. Debit notes and payables share `ApPages.jsx` (its record guard, approval panel and payables service). Payment proposals, payments and bank accounts share `PaymentPages.jsx` and the payment service. All five reuse the finance form helpers from P638, the on-page question and download helpers from P641, and the export and record patterns from P646–P650. The baseline is `d0976a92`, `main` after the P633–P650 merge, and the implementation is `c08a17b396b864650d4db6cff3555a8bdd2cf097`.

All captures use the synthetic world in `e2e/pm-fixture.js` (`pmWorld`). It is a fresh company with the 2026-27 financial year and one project (Tower A), holding:
- **Vendors:** Deccan Cement Traders, with a bank account on file and the name matched, and Charminar Facility Services, with no bank account, so it is paid by cheque.
- **Approved AP bills:** Deccan ₹1,18,000 less TDS ₹2,000 (net ₹1,16,000), Deccan ₹59,000 less TDS ₹1,000 (net ₹58,000), and Charminar ₹23,600 with no TDS.
- **Debit notes on Deccan,** made by the finance executive: ₹5,900 for a rate difference, waiting for approval, and ₹1,180 for short supply, as a draft.
- **Company bank accounts,** set up by the CFO: HDFC current account, with cheques 200001–200100, and SBI cash credit, with no cheques.
- **Payment proposals:**
  - One pays the ₹1,16,000 bill by NEFT. The finance executive made and sent it, the accounts manager approved it, the CFO released it, and it was confirmed with the bank's UTR, giving one payment, PAID.
  - Two pays the ₹58,000 bill and is a draft.

The flags `ff.fin.p2303` and `ff.fin.p2304` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/debit-notes` | P651 | `fin.debit_note.view` · `ff.fin.p2303` | List report | ACCMGR, CFO, FINEX, DIR, QS (denied) | Pass |
| `/finance/payables` | P652 | `fin.bill.view` · `ff.fin.p2303` | Report | ACCMGR, CFO, FINEX, DIR, QS (denied) | Pass |
| `/finance/payment-proposals` | P653 | `fin.proposal.view` · `ff.fin.p2304` | List report | ACCMGR, CFO, FINEX, DIR, QS (denied) | Pass |
| `/finance/payments` | P654 | `fin.payment.view` · `ff.fin.p2304` | List report | ACCMGR, CFO, FINEX, DIR, QS (denied) | Pass |
| `/finance/bank-accounts` | P655 | `fin.bank.view` · `ff.fin.p2304` | Form | CFO, ACCMGR, FINEX, QS (denied) | Pass |

The acceptance roles are CFO, ACCMGR and the finance maker (FINEX) on every route. DIR (who reads but does not export) and QS (who holds no finance grant) were added to show where a control must not appear.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- One debit note and the new debit note form.
- The four payables tabs.
- The paid run and the draft proposal.
- The new proposal form.
- One payment and the cheque register.
- The bank account form.

Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 290 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 203 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 75 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A direct `/finance/debit-notes?new=1` showed the note form to the CFO, who holds no `fin.debit_note.create`. It now shows No permission. This is the only change of state in the probe.
- `/finance/payment-proposals?new=1` and `?edit=` now check `fin.proposal.create` and `fin.proposal.edit` before showing the form. Before, the CFO saw a refusal for the list of bills, not for the form.
- The debit note, proposal and payment lists offered Export to everyone who reads them. Export now needs `fin.debit_note.export`, `fin.proposal.export` or `fin.payment.export`, so DIR sees no Export.
- The TDS report's Export CSV was offered to every reader, and the server refused DIR with a pop-up. The statement, the balance confirmation and the three report CSVs are now offered only with `fin.bill.export`.
- A missing debit note, proposal or payment (404) showed "No permission". It now says the record does not exist and links back to its list.

**Search.** The debit note, proposal and payment lists declared no searchable column, so the Search box changed nothing. They now search:
- **Debit notes:** note number, vendor, the vendor's note number and what it is for.
- **Proposals:** proposal number and bank.
- **Payments:** payment number, payee, UTR, cheque number and proposal.

**Exports.**
- The three list exports and the proposal and payment CSV routes stopped at 100 rows.
- Debit notes had no CSV route of their own. It is now `GET /fin/debit-notes/export`, declared in the route policy with `fin.debit_note.export`.
- All of them now go through the shared exporter: every row, filters and ticked rows honoured, and the audit entry. The CSV routes keep their columns and BOM and report `x-export-rows`.
- The list exports sit behind their page's flag.

**State in the address.**
- **Lists:** the three lists keep search, filters, sort and page, and Back from a record restores them.
- **Payables:** the tab is kept, and so are the vendor on the ledger and the TDS dates. A reload or shared link reopens the same report.
- **Payment run:** the Lines, Payments and Approvals tab is kept.
- **Payments:** the cheque register tab and its bank are kept.
- **Tabs:** the arrow keys, Home and End move between tabs.

**Questions asked on the page.**
- These used browser pop-ups: withdraw and cancel on a debit note (`prompt()`); withdraw, cancel and dropping a line on a proposal (`prompt()`); and release (`confirm()`).
- All of them now open the on-page panel from P641. Its heading takes the focus, the reason is checked (at least 5 characters), and Not now returns the focus to the button. The release question states the count and the total.
- These downloads show "Preparing the file…" while they run, and a failure is shown on the page rather than in a pop-up or nowhere: the bank file, cheques, proposal print, payment advice, vendor statement, balance confirmation and report CSVs.

**Forms.** Each form now checks before sending, shows an error summary that takes the focus and links to each field, and keeps what was typed. Server errors for single fields now appear next to their fields; before, the pages passed a string where `Field` expects an error object.
- **Debit note:** vendor; the bill number as a whole number or empty; a date not after today; what it is for (at least 3 characters); an amount above zero with two decimals; GST.
- **Payment proposal:**
  - Checks the bank, a pay date of today or later, at least one line, and each line's amount.
  - The summary names each line and moves to the step and field with the problem.
  - Save used to stay disabled with no reason given.
  - If "Save and send" created the draft but the send failed, it no longer makes a second draft.
- **Bank's confirmation:** the paid date cannot be after today, and a returned payment or cancelled cheque needs a reason of at least 5 characters. The return button used to stay disabled with no reason given.
- **Bank account:**
  - Checks the code, names, IFSC, account number (9 to 18 digits, required on a new account), ledger account, and both ends of the cheque book.
  - The form's heading takes the focus when it opens, and closing it returns the focus to the button that opened it.
  - A change by someone else (409) offers Reload in the summary, which reads the account again.
- **Approval comment on a proposal:** returning or rejecting needs a comment, shown at the field. Before, it was shown at the top of the page.

**Reports.**
- Each payables tab states its date and that amounts are in ₹: the ledger "up to", the ageing and MSME "As on", and the TDS range.
- The TDS range is checked (both dates, the end not before the start) and applies on Show.
- The ledger, ageing and TDS tables have a totals row, and on a phone every cell, totals included, is labelled with its column. The ageing totals row was unlabelled and its Overdue cell was empty.
- The ageing and MSME reports gain the CSV export the service already offered.
- A vendor with no entries now gets an empty state instead of an empty table.

**Layout.**
- Every control on the five routes is a 44 px target, and the bill and advance checkboxes sit in 44 px boxes.
- The inline pixel styles of the proposal, confirmation and bank rows are now classes in `masters.css`.
- Tables on the payment pages label their cells for the phone layout.

No approval band, segregation-of-duties rule, TDS figure, payment mode rule, bank file, cheque numbering or ledger figure changed.

## Checks run

| Check | Result |
|---|---|
| `tests/pm-p651.test.js` | 2 pass, 0 fail (0 of 2 pass on the original server code) |
| `node --test --test-concurrency=1` with `pmt-p2304`, `ap-p2303`, `pe-p646`, `posting-p2302`, `ar-p2305`, `pay-golden-ap-ts`, `i18n-lint`, `design-literals` (and `pm-p651`) | 24 pass, 0 fail |
| `gl-p2301`, `gl-p641`, `posting-branches`, `posting-p2302` | 23 pass, 0 fail |
| `e2e/pm-p651.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p651-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| `list-api`, `openapi-routes`, `export-pack36`, the flag and security suites (`flags`, `flags-pack70`, `flag-maker-checker`, `hse-security`, `sct-security`, `security-api`) | 70 pass, 0 fail (after the fix below) |
| Existing `pmt-p2304`, `ap-p2303`, `ar-p2305`, `posting-p2302`, `gl-p2301` and `fin` specs (default config, desktop and phone) | 16 pass, 0 fail |
| `e2e/pe-p646.spec.js` and `e2e/gl-p641.spec.js` (shared `ApPages.jsx`, helpers and CSS), three sizes | 30 pass, 0 fail |
| `npm run build`, `npm run typecheck`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi` | OK, 5,333 routes, none stale (one route added and declared) |
| `npm run erp:flag-check` | OK after `--write`; only the server use count of `ff.fin.p2304` changed |

`e2e/pmt-p2304.spec.js` now answers the on-page release question instead of a browser dialog.

One fault outside the pages was found and fixed during verification. `sct-security` failed its secret scan with "needs the repository checkout": the scan lists the repository with `git ls-files`, under the 1 MB output buffer that `execFileSync` defaults to. The listing was already 1.04 MB, and this batch's evidence files took it over, so git failed with ENOBUFS. That would have broken the suite on `main` after this commit. `scripts/lib/secrets.mjs` now allows 64 MB. Nothing else about the scan changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pm-p651 --trace off
P651_OUT=audit-reports/p651-p655/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p651-probe --trace off
node --test --test-concurrency=1 tests/pm-p651.test.js
```

## Sign-off

- **CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts of all five routes (P651–P655), as shown in [`result/`](result).
- **Shared with siblings:**
  - AP bills (P650) shares `guardOf`, `Decide` and the payables service in `ApPages.jsx`, and its list and form were not changed.
  - The run's payments tab, the payment page and the cheque register share `PaymentPages.jsx` with the three payment routes, and are covered by the same probe.
- **Not changed (follow-ups):**
  - ~~The debit note form still asks for the AP bill by its number.~~ Done after the merge. The form now lists the vendor's approved bills, read from the vendor ledger the maker already reads (`fin.bill.view`). It needs no new route. Changing the vendor clears the bill, and if the ledger cannot be read the number can still be typed. This is covered in `e2e/pm-p651.spec.js` at three sizes.
  - Both fixture bank accounts post to the one bank ledger account, so their book balances are the same.
- **Next dependency:** P656 onward.
