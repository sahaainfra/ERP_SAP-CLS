# P641–P645 General ledger pages

Five routes, one reviewed diff, because the journals, manual journal, ledger, trial balance and recurring journals pages share `JournalsPage.jsx` (the GL runner and, now, the on-page question and download helpers), `JournalEntryPage.jsx` (the line editor), the GL service and the finance form helpers from P638. The baseline is `468e6401` and the implementation is `159df8d2142c6f17dcb4ede3a2dc774c315890e0`.

All captures use the synthetic ledger in `e2e/gl-fixture.js` (`glWorld`). It is a fresh company with the 2026-27 financial year and one project, Tower A, holding:
- **Posted journals:** generator hire of ₹25,000.75 on 15 June, and site security of ₹12,000 on 10 July. Both debit site overheads on the project and credit the bank; the finance maker (FINEX) prepares them and the accounts manager approves.
- **Draft:** hoarding repairs, ₹5,000 on 1 August, not posted.
- **Recurring template:** site office rent, ₹18,000 monthly, active.

So overheads close at ₹37,000.75 Dr and the trial balance totals ₹37,000.75 on each side. The flag `ff.fin.p2301` is on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/journals` | P641 | `fin.journal.view` · `ff.fin.p2301` | List report | ACCMGR, FINEX, CFO, DIR, QS (denied) | Pass |
| `/finance/journal-entry` | P642 | `fin.journal.create` · `ff.fin.p2301` | Form | FINEX; ACCMGR and CFO (denied, they approve) | Pass |
| `/finance/ledger` | P643 | `fin.ledger.view` · `ff.fin.p2301` | List report | ACCMGR, FINEX, DIR, QS (denied) | Pass |
| `/finance/trial-balance` | P644 | `fin.ledger.view` · `ff.fin.p2301` | Report | ACCMGR, FINEX, CFO, DIR, QS (denied) | Pass |
| `/finance/recurring-journals` | P645 | `fin.journal.view` · `ff.fin.p2301` | List report | ACCMGR, FINEX, CFO, DIR, QS (denied) | Pass |

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. They include the journal object page and the recurring template page. Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 180 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 116 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 36 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- The journals list showed Export to DIR, and the ledger and trial balance showed Export CSV to DIR. DIR reads but holds no `fin.journal.export`, so those clicks ended in a 403 pop-up.
- A direct `?new=1` on recurring journals showed the template form to every reader. It now shows No permission without `fin.recurring.manage`.

**Search.** The journals and recurring lists declared no searchable column, so the Search box changed nothing. They now search voucher, draft number and narration (journals), and template number, name and narration (recurring).

**Exports.**
- The journal export stopped at 100 rows, and its XLSX and PDF choices both downloaded CSV.
- The recurring list offered Export, but no export was registered for it.
- The ledger export stopped at the first 500 postings.
- Now both lists go through the shared exporter: every row, filters and ticked rows honoured, a real workbook and PDF, and the audit entry. The CSV route keeps its columns and BOM. The ledger export reads every page.
- All CSV exports report `x-export-rows`. The list exports sit behind `ff.fin.p2301`, like the pages.

**State in the address.**
- The journal and recurring lists keep search, filters, sort and page, and Back from a record restores them.
- The ledger keeps its page as well as the account, dates and dimensions.

**Questions asked on the page.**
- Withdraw, cancel, delete and reverse on a journal; pause, resume and end on a template; and carry-forward on the trial balance used to open browser `prompt()`, `confirm()` and `alert()` pop-ups.
- They now open a panel on the page. Its heading takes the focus, the reason (at least 5 characters) and the reversal date are checked with an error summary, and Not now returns the focus to the button that opened it.
- Print and export show "Preparing the file…" while they run, and a failure is shown on the page.

**Forms.**
- **Checked before sending:** the manual journal and the recurring template check the date, narration (3 characters, as the server requires), name, accrual date, at least two lines with an account and an amount, and debits equal to credits when sending. Save draft still keeps an unbalanced draft. An untouched draft is stopped on the page.
- **Error summary:** it takes the focus and links to each field.
- **Field errors:** server errors for single fields never appeared next to their fields, because the pages passed a string where `Field` expects an error object. They now appear.
- **Version conflict:** Reload reads the journal or template again and keeps everything typed.
- **No duplicate drafts:** if "Save and send" created the draft but the send failed, a second click made another draft. It now updates the first.
- **Missing or posted records:** a missing journal or template says so with a link back. A posted journal opened in the form shows "can no longer be changed" with a link to it, not a permission refusal.

**Reports.**
- The ledger and trial-balance dates are checked before the report is requested (the first date must be on or before the last), and the account is required.
- A failed ledger read shows Retry.
- On phones the trial balance and journal totals are labelled, and amounts stay on one line.

**Layout.**
- Every control on the five routes is a 44 px target.
- On phones the list's Views, Columns and Export menus opened as a sheet fixed with no bottom offset. On a short list its buttons sat under the bottom navigation and could not be tapped (found by the phone export test). The open menu now takes its own row and opens in place, as on the billing registers.

No posting, balance, approval band, period rule or ledger figure changed. The posted journals, voucher numbers, running balances and trial-balance totals are the same before and after.

## Checks run

| Check | Result |
|---|---|
| `node --test --test-concurrency=1 tests/gl-p641.test.js tests/gl-p2301.test.js tests/fin.test.js tests/posting-p2302.test.js tests/ap-p2303.test.js tests/ar-p2305.test.js` | 24 pass, 0 fail |
| `e2e/gl-p641.spec.js` with `e2e/fin-p638.spec.js` (shared helpers), desktop, tablet and phone | 24 pass, 0 fail |
| `e2e/p641-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `gl-p2301`, `ap-p2303`, `ar-p2305`, `fin` specs (default config, desktop and phone) | 12 pass, 0 fail |
| `npm run build`, `npm run typecheck`, scoped ESLint | Pass |
| `tests/i18n-lint.test.js`, `tests/design-literals.test.js` | 6 pass, 0 fail |
| `npm run erp:route-check`, `npm run erp:openapi` | OK, 5,332 routes, none stale |
| `npm run erp:flag-check` | OK after `--write`; only one more server use of `ff.fin.p2301` was counted |

The server test `tests/gl-p641.test.js` covers the following:
- **Journals:** 105 journals export in full from page 2 through both paths. Search narrows the file to one, XLSX is a workbook, DIR gets 403, and with the flag off both list exports return 404.
- **Recurring templates:** three templates export, and Search narrows them to one.
- **Ledger and trial balance:** 600 postings export in full (the page shows 100), with the running balance reaching ₹600. The trial balance file's totals row balances. DIR gets 403 on both exports but still reads the ledger.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js gl-p641 --trace off
P641_OUT=audit-reports/p641-p645/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p641-probe --trace off
node --test --test-concurrency=1 tests/gl-p641.test.js tests/gl-p2301.test.js
```

## Open items and next dependency

- **CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts of all five routes (P641–P645), as shown in [`result/`](result).
- **Save bar on phones.** The manual journal's save bar stays pinned to the bottom. That is the platform's form action bar, which already sits above the phone dock and reserves scroll space so a focused field is not hidden. It was kept as it is.
- **Table captions on phones.** The caption of a stacked table is narrow on phones. This comes from the global phone table style and was left for the platform owner.
- **Next:** integration review with P633–P640 (the parent work on this branch), then P646 onward.
