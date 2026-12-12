# P646–P650 Posting engine and AP bills pages

Five routes, one reviewed diff. The four posting engine routes share `PostingPages.jsx` (its record guard and approval panel) and the posting service. AP bills reuses the same patterns, and the finance form helpers from P638 and the on-page question and download helpers from P641. The baseline is `7ce637ad` and the implementation is `ee81c6d94d4fbea02754a524ad13659c8fee7b8d`.

All captures use the synthetic world in `e2e/pe-fixture.js` (`peWorld`). It is a fresh company with the 2026-27 financial year, one project (Tower A) and a site store, holding:
- **History from before the engine, in the outbox:** two goods receipts in May (₹42,000 and ₹18,500.50) and a vendor invoice of ₹11,800 from an unregistered supplier, which cannot post.
- **Replays:** RPL/00001 replays those events. IT administration sent it, and the accounts manager and the CFO approved it, so two events post and the invoice waits in Failed Postings with `SUPPLY_UNKNOWN`. RPL/00002 is a draft dry run.
- **Direct expense bills** from one vendor (Charminar Facility Services): ₹59,000 approved by the head of the maker's department and the accounts manager, ₹23,600 waiting for approval, and ₹11,800 as a draft.

The flags `ff.fin.p2302` and `ff.fin.p2303` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/posting-rules` | P646 | `fin.posting_rule.view` · `ff.fin.p2302` | List report | ACCMGR, CFO, FINEX, AUD, QS (denied) | Pass |
| `/finance/failed-postings` | P647 | `fin.posting.view` · `ff.fin.p2302` | List report | ACCMGR, CFO, FINEX, QS (denied) | Pass |
| `/finance/posting-replay` | P648 | `fin.replay.view` · `ff.fin.p2302` | List report | ACCMGR, CFO, ITADM, FINEX (denied: no replay grant) | Pass |
| `/finance/reconciliation` | P649 | `fin.posting.view` · `ff.fin.p2302` | Report | ACCMGR, CFO, FINEX, QS (denied) | Pass |
| `/finance/ap-bills` | P650 | `fin.bill.view` · `ff.fin.p2303` | List report | ACCMGR, CFO, FINEX, DIR, QS (denied) | Pass |

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. They include one rule, one failed posting, one replay run, one AP bill and the new direct bill form. Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 357 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 263 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 74 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A direct `/finance/ap-bills?new=1` showed the direct bill form to the CFO, who holds no `fin.bill.create`. The probe recorded it as a page. It now shows No permission. This is the only change of state in the probe.
- The AP bills list offered Export to everyone who reads bills. It now needs `fin.bill.export`, so DIR sees no Export.
- A missing rule, posting, replay or bill (404) showed "No permission". It now says the record does not exist and links back to its list.

**Search.** The posting rules, postings and AP bills lists declared no searchable column, so the Search box changed nothing. They now search:
- **Posting rules:** code, name and event.
- **Postings:** document, reason code and message.
- **AP bills:** AP bill number, payee, their bill number and description.

**Exports.**
- The posting rules list offered Export, but no export was registered for it.
- The postings and AP bill exports, through both the CSV route and the list export, stopped at 100 rows.
- All of them now go through the shared exporter: every row, filters and ticked rows honoured, and the audit entry. The CSV routes keep their columns and BOM and report `x-export-rows`.
- The list exports sit behind their page's flag.

**Replays as a List Report.** The replay runs were a plain table of the latest 100. They are now the List Report `fin.replays`, with filter, sort, pages, search, export and the address. `GET /fin/replays` returns the list shape, and `tests/posting-branches.test.js` was updated to read it.

**State in the address.**
- The four lists keep search, filters, sort and page, and Back from a record restores them.
- The reconciliation reads `asOf` from the address and keeps it there. It used to always open on today's date.

**Questions asked on the page.**
- Withdraw and cancel on a rule and on a replay, and hold, release, withdraw and cancel on a bill, used browser `prompt()` pop-ups.
- Deleting a draft bill asked nothing.
- "Post all again" ran at once.
- All of these now open the on-page panel from P641. Its heading takes the focus, the reason is checked, and Not now returns the focus to the button. After "Post all again" the page says how many posted, for example "0 of 1 posted again".
- Bill print shows "Preparing the file…" while it runs, and a failure is shown on the page, not in a pop-up.

**Forms.** Each form now checks before sending, shows an error summary that takes the focus and links to each field, and keeps what was typed:
- **Rule editor:** name, priority from 1 to 999, date, a reason of at least 5 characters, condition fields, and at least one debit and one credit line with an account and an amount.
- **Closing a failed posting:** what was done (at least 5 characters) and, when put right by a journal, the journal number.
- **Dry run:** at least one event, with the dates in order.
- **Direct bill:** vendor, date, description, expense account, an amount above zero with two decimals, GST, and credit days from 0 to 365.
- **Approval comment:** returning or rejecting needs a comment.

Server errors for single fields never appeared next to their fields, because the pages passed a string where `Field` expects an error object. They now appear. If "Save and send" created the bill but the send failed, it no longer makes a second draft.

**Reports.** The reconciliation:
- Shows its date in the status line.
- Counts checks, differences and events not posted.
- Labels the first column "Check", where there used to be two "Sub-ledger" columns, and makes it the row header.
- Links each event type not posted to Failed Postings with that event filtered.

The failed posting preview shows the account code and name, not its database id.

**Layout.** Every control on the five routes is a 44 px target, and the replay's event checkboxes are 44 px rows.

No rule, posting, approval band, TDS figure, hold rule or ledger figure changed.

## Checks run

| Check | Result |
|---|---|
| `node --test --test-concurrency=1` with `pe-p646`, `posting-p2302`, `posting-branches`, `ap-p2303`, `gl-p641`, `gl-p2301`, `ar-p2305`, `i18n-lint` and `design-literals` | 37 pass, 0 fail (`pe-p646`: 0 of 2 pass on the original code) |
| `e2e/pe-p646.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p646-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| `e2e/gl-p641.spec.js` with `e2e/fin-p638.spec.js` (shared helpers and CSS), three sizes | 24 pass, 0 fail |
| Existing `posting-p2302`, `ap-p2303`, `ar-p2305`, `gl-p2301` and `fin` specs (default config, desktop and phone) | 14 pass, 0 fail |
| `npm run build`, `npm run typecheck`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi` | OK, 5,332 routes, none stale |
| `npm run erp:flag-check` | OK after `--write`; only the server use counts of the two flags changed |

One fault was found and fixed during verification. The existing posting spec crashed the replay page on the CFO's final approval. The new comment-error state in the approval panel was declared after its early return, so the number of hooks changed once the approval was done. The state is now declared first, and `pe-p646.spec.js` completes an approval on the page to guard it. `e2e/ap-p2303.spec.js` now answers the on-page hold question instead of a browser prompt.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pe-p646 --trace off
P646_OUT=audit-reports/p646-p650/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p646-probe --trace off
node --test --test-concurrency=1 tests/pe-p646.test.js tests/posting-p2302.test.js tests/posting-branches.test.js tests/ap-p2303.test.js
```

## Open items and next dependency

- **CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts of all five routes (P646–P650), as shown in [`result/`](result).
- **Shared with siblings:** the approval panel in `ApPages.jsx` is also used by Debit Notes, which now gets the same comment check. The debit note list export and its prompts were not changed (outside this batch).
- **No export grant for posting rules, postings or replays.** Part 23.02 defines none, so these lists export for whoever may read them. Postings already did that before this change.
- **Next:** integration review with P633–P645 on this branch, then P651 onward.
