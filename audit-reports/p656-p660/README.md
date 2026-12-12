# P656–P660 Receivables, collections, bank reconciliation, imprest and cash position

Five routes, one reviewed diff:
- **Receivables and collections** share `ArPages.jsx` and the receivables service (part 23.05).
- **Bank reconciliation, imprest and cash position** share `CashPages.jsx` (part 23.06).

All five reuse:
- the finance form helpers from P638;
- the on-page question and download helpers from P641;
- the record, export and upload patterns from P651.

The baseline is `bb44b07e`, and the implementation is `64e1f748d23d5a93b5f79780c6843d2d3d6bb1ba`.

All captures use the synthetic world in `e2e/ar-fixture.js` (`arWorld`). It is a fresh company with the 2026-27 financial year and one project (Tower A), holding:
- **The client:** Telangana Housing Board (GSTIN 36).
- **Three receivables from tax invoices:**
  - ₹1,18,000, due 31 July (overdue);
  - ₹59,000, due 14 September (overdue);
  - ₹23,600, due in a month.
- **HDFC current account:** set up by the CFO, with a book opening balance of ₹5,00,000.
- **A receipt** of ₹1,00,000 with TDS of ₹2,000, entered and posted by the finance executive and set against the oldest invoice.
- **A follow-up call** on the second invoice, with a promise to pay.
- **The Tower A site imprest** (limit ₹25,000), kept by the site accountant:
  - its ₹20,000 float was a contra withdrawal from the bank, made by the finance executive and approved by the accounts manager;
  - a ₹450 transport voucher has been sent.
- **The bank statement,** imported with three lines. The float cheque and the receipt matched by themselves, and the bank charges of ₹295 wait to be matched.

The flags `ff.fin.p2305` and `ff.fin.p2306` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/receivables` | P656 | `fin.invoice.view` · `ff.fin.p2305` | List report | ACCMGR, CFO, FINEX, DIR, PM, QS (denied) | Pass |
| `/finance/collections` | P657 | `fin.followup.view` · `ff.fin.p2305` | Form | ACCMGR, CFO, FINEX, PM, QS (denied) | Pass |
| `/finance/bank-reconciliation` | P658 | `fin.bank_statement.view` · `ff.fin.p2306` | Form | FINEX, ACCMGR, CFO, QS (denied) | Pass |
| `/finance/imprest` | P659 | `fin.imprest_voucher.view` · `ff.fin.p2306` | Form | SACC, ACCMGR, CFO, FINEX, QS (denied) | Pass |
| `/finance/cash-position` | P660 | `fin.cash_position.view` · `ff.fin.p2306` | Form | ACCMGR, CFO, FINEX, QS (denied) | Pass |

The acceptance roles CFO, ACCMGR and the finance maker (FINEX) were checked on every route. Other roles were added where a control must or must not appear:
- the site accountant (SACC), the imprest's custodian;
- PM, who follows up but does not see receipts;
- DIR, who reads but does not export;
- QS, who holds no finance grant.

The routes open from the menu and by direct link. Every probe opens each route by its link, and the specs move between them through the page links.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- the receipts tab, one receivable and one receipt;
- the new receipt and other-income forms;
- the receivables ageing;
- the client statement and the TDS tab;
- the match and statement steps;
- the vouchers tab, one voucher and the cash count;
- one contra entry and the contra form.

Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 184 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 128 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 54 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A direct `/finance/receivables?new=receipt` or `?new=income` showed the form to the CFO, who holds neither `fin.receipt.create` nor `fin.invoice.create`. Saving was refused only on the server. Both now show No permission, and this is the only change of state in the probe.
- The receivables and receipts lists offered Export to everyone who reads them. Export now needs `fin.invoice.export` or `fin.receipt.export`, so DIR sees no Export.
- The collections TDS tab was offered to PM, who cannot see receipts, and then refused. It is now offered only with `fin.receipt.view`, and a link to `?tab=tds` falls back to the worklist.
- A missing record showed "No permission". This covered a receivable, receipt, credit note, write-off, voucher, replenishment or contra (404). It now says the record does not exist and links back to its list.

**Search and exports.**
- Neither the receivables list nor the receipts list declared a searchable column, so Search changed nothing. Receivables now search the number, client and invoice number; receipts search the number, client and UTR or cheque.
- Both list exports and both CSV routes stopped at 100 rows. They now use the shared exporter: every row, filters and ticked rows honoured, and the audit entry.
- The CSV routes report `x-export-rows`.
- The list exports sit behind `ff.fin.p2305`.

**State in the address.**
- **Receivables:** the tab is kept, along with the list's search, filters, sort and page. Back from a record restores them, and one tab's search is not carried into another tab.
- **Collections:** the tab, the overdue bucket, the statement's client and the ageing date are kept.
- **Bank reconciliation:** the bank, the step and the statement date are kept.
- **Imprest:** the imprest and the tab are kept.
- **Cash position:** the date is kept.
- **Defaults:** a date equal to today, and the first tab, are left out of the address.
- **Tabs:** the arrow keys, Home and End move between them, and each tab names its panel.

**Questions asked on the page.**
- These used `prompt()`:
  - withdraw and cancel on a receivable, credit note and write-off;
  - cancel on a receipt and on an imprest voucher;
  - setting a statement line aside.
- They now open the on-page panel from P641. Its heading takes the focus, the reason is checked (at least 5 characters), and Not now returns the focus to its button.
- These downloads now say "Preparing the file…" while they run and show a failure on the page: the invoice print, the dunning letter and the client statement PDF. Before, the statement PDF used `alert()`, and the others showed a failure only at the top of the page.

**Forms.** Each form now checks before sending, shows an error summary that takes the focus and links to each field, and keeps what was typed. Server errors for single fields now appear next to their fields; before, the pages passed a string where `Field` expects an error object.
- **Receipt:**
  - Checks the client, the bank, a date not after today, and amounts in rupees with two decimals.
  - It checks that the receipt is not nil, the TDS section when TDS is entered, and that the allocations bring no more than the receipt or an invoice's balance.
  - Save and Post used to stay disabled with no reason given.
- **Other income:** the party, income account, what it is for, the date and the amounts.
- **Follow-up:** what was said, a date not after today, and the promise date when an amount is promised.
- **Credit note:** the taxable amount and what it is for.
- **Write-off:**
  - Checks an amount of at most the open balance and a reason of at least 5 characters.
  - Each form on the receivable shows its own errors.
- **Approval comment:** returning or rejecting needs a comment, shown at the field. Before, it was shown at the top of the page.
- **Statement import:** the file is required; Import used to stay disabled with no reason given.
- **Posting a bank line:** the account and the narration are checked.
- **Imprest voucher:**
  - The amount, payee, what it is for, the date and the expense head are checked as the server does. Before, Save stayed disabled until an amount and payee were typed.
  - A voucher kept on the phone while offline is checked the same way before it is queued, and the offline path is unchanged.
- **Replenishment:** the bank is required.
- **Cash count:** each count must be a whole number.
- **Contra:**
  - Checks the bank or cash at each end, another bank for a transfer, the amount, a date not after today, and the purpose.
  - Its heading takes the focus when it opens. A new Not now closes it, and the focus returns to New contra entry.

**Reports.**
- The receivables ageing, collections ageing, bank reconciliation statement and cash position say which date they are for. Their dates are checked (a date, not after today): a wrong date is shown at the field, and the last good report stays on screen.
- The ageing and the client statement have a totals row.
- The position's totals add the available figure.
- On a phone every cell, totals included, is labelled with its column.

**Layout.**
- Every control on the five routes is a 44 px target: the list headers and chips, the links, the chart's table, CSV and PNG buttons, and the tabs.
- The receipt's allocation checkbox sits in a 44 px row.
- The statement file and the bill photo are chosen through a button that the file input now covers, so the target is the button's. The button shows the focus ring. This rule also applies to the P651 bank-response upload.
- The inline pixel styles of the cards are now the P651 classes in `masters.css`.

No posting, paise amount, TDS or GST figure, allocation rule, ageing bucket, approval band, segregation-of-duties rule, BRS calculation or imprest limit changed.

## Checks run

| Check | Result |
|---|---|
| `tests/ar-p656.test.js` | 1 pass, 0 fail (0 of 1 pass on the original server code) |
| `node --test --test-concurrency=1` with `ar-p2305`, `cash-p2306`, `ap-p2303`, `pm-p651` (and `ar-p656`) | 13 pass, 0 fail |
| `i18n-api`, `i18n-lint`, `i18n-words`, `sct-security` | 17 pass, 0 fail |
| `e2e/ar-p656.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p656-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `ar-p2305`, `cash-p2306`, `ap-p2303`, `pmt-p2304` specs (default config, desktop and phone) | 10 pass, 0 fail |
| `e2e/pm-p651.spec.js` and `e2e/gl-p641.spec.js` (shared helpers and `masters.css`), three sizes | 30 pass, 0 fail (see the note below) |
| `npm run build`, `tsc --noEmit`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi`, `npm run erp:flag-check` | OK, 5,333 routes, none stale; 281 flags consistent |

In the long combined run, one `pm-p651` phone test (P653) stalled until its five-minute limit. It passed when run alone and again in a full run of that file on the phone (10/10 together with `ar-p656`). It touches none of this batch's pages.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js ar-p656 --trace off
P656_OUT=audit-reports/p656-p660/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p656-probe --trace off
node --test --test-concurrency=1 tests/ar-p656.test.js
```

## Sign-off

- **CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts of all five routes (P656–P660), as shown in [`result/`](result).
- **Shared with siblings:**
  - Credit notes and write-offs (opened from a receivable) share `ArPages.jsx` and are covered by the same changes.
  - The imprest replenishment page shares `CashPages.jsx`.
  - The upload rule in `masters.css` also serves the P653 bank response; `pm-p651` passes.
- **Not changed (follow-ups):**
  - Bank reconciliation still uses the bank-account read (`fin.bank.view`) to list its banks. Every role that reads statements holds it today.
  - ~~A voucher above the photo threshold is refused only by the server.~~ Done after the merge:
    - The imprest's view now carries the company's `fin.imprest.photo_above` (₹500 by default).
    - The phone asks for the bill's photo before it sends a voucher above it, or keeps one offline, where it would have been refused later.
    - The server's rule is unchanged.
    - This is covered in `e2e/ar-p656.spec.js` at three sizes.
- **Next dependency:** P661 onward.
