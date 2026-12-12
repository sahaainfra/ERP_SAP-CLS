# P661–P665 e-Invoices, e-way bills, GST settings, GSTR-2B reconciliation and GST & TDS returns

Five routes, one reviewed diff:
- **e-Invoices, e-way bills and GST settings** share `GstPages.jsx` and the GST service (part 23.07, flag `ff.fin.p2307`).
- **GST reconciliation and GST & TDS returns** share `GstReconPages.jsx` (part 23.08, flag `ff.fin.p2308`).

All five reuse:
- the finance form helpers from P638 (`FormErrors`, `check`, `keepInAddress`);
- the on-page question and download helpers from P641 (`AskPanel`, `DownloadButton`, `useDownload`);
- the record, export and upload patterns from P651 and P656.

The baseline is `66e27b3d`, and the implementation is `2ca1ad91` (with `7c24b724`, which makes the IRN-due worklist's Open link a 44 px button on a phone).

All captures use the synthetic world in `e2e/gst-fixture.js` (`gstWorld`). It is a fresh company with the 2026-27 financial year, one project (Tower A) and its own GSTIN in Telangana (36), holding:
- **The GST settings:**
  - a version proposed by the accounts manager and approved by the CFO (AATO ₹120 crore; e-invoicing and e-way bills on, through the GSP sandbox);
  - a second version (e-way bill alert at 12 hours) sent to the CFO and waiting.
- **One client,** Maharashtra Housing Board (GSTIN 27), with five tax invoices of construction work (SAC 9954, IGST 18 %):
  - ₹14,75,000 of three days ago: its IRN generated, and its e-way bill made (720 km, truck TS09EA1234);
  - ₹3,54,000 of 22 days ago, waiting for its IRN (past day 20 of the 30-day window);
  - ₹2,36,000 of 40 days ago, past the window (blocked);
  - ₹5,90,000 on the 5th of last month, reported earlier;
  - ₹1,18,000 of yesterday, whose number is too long for the IRP: its IRN failed and waits for a retry.
- **Three vendors** with five bills of last month, and GSTR-2B of last month imported:
  - INV/101 matches, INV/102 differs in amount, B-77 in date, B-78 is not in 2B;
  - Z-9 of Bengaluru Tiles is in 2B but not in the books;
  - a labour-contract bill carries TDS 194C of ₹4,000 for the quarter's statement.
- **The ITC review** of last month, made and sent by the accounts manager (waiting for the CFO), and **GSTR-1** of last month prepared.

The flags `ff.fin.p2307` and `ff.fin.p2308` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/e-invoices` | P661 | `fin.einvoice.view` · `ff.fin.p2307` | List report | ACCMGR, CFO, FINEX, AUD, STOREMGR, QS (denied) | Pass |
| `/finance/e-way-bills` | P662 | `fin.ewaybill.view` · `ff.fin.p2307` | Report | ACCMGR, CFO, STOREMGR, FINEX, QS (denied) | Pass |
| `/finance/gst-settings` | P663 | `fin.gst_setting.view` · `ff.fin.p2307` | Form | ACCMGR, CFO, FINEX, AUD, QS (denied) | Pass |
| `/finance/gst-reconciliation` | P664 | `fin.gst_recon.view` · `ff.fin.p2308` | Form | ACCMGR, CFO, FINEX, AUD, QS (denied) | Pass |
| `/finance/gst-returns` | P665 | `fin.gst_return.view` · `ff.fin.p2308` | Form | ACCMGR, CFO, FINEX, AUD, QS (denied) | Pass |

The acceptance roles CFO, ACCMGR and the finance maker (FINEX) were checked on every route. Other roles were added where a control must or must not appear:
- the store manager (STOREMGR), who works e-way bills but not e-invoices;
- AUD, who reads and exports;
- QS, who holds no GST grant.

The routes open from the menu and by direct link. Every probe opens each route by its link, and the specs move between them through the page links.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- the IRN-due worklist, one e-invoice, the failed e-invoice and a missing one;
- one e-way bill under its own route and the new e-way bill form;
- the new settings form and the version waiting for the CFO;
- the missing-in-2B category, the ITC reviews and one review;
- the TDS statement and the compliance calendar.

Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 289 → 2 (see below) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 202 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 58 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The two desktop controls left are the shell's breadcrumb Home link and its Add to favourites button on the missing e-invoice. They are page chrome outside the route: the probe measures the whole `main` area when a record is missing, because there is no route section to scope to. Before the change that page was counted as a refusal (No permission), so it was not measured. Every role and route is otherwise the same in both runs: 42 pages; 7 refusals before, now 6 refusals and the 1 missing record.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A direct `/finance/e-way-bills?new=1` showed the new e-way bill form to the CFO, who holds no `fin.ewaybill.generate`, and refused it inside the form. It now shows No permission.
- The store manager's e-way bill register was the e-invoice page: its heading and tabs were the e-invoices', and its rows and back link went to `/finance/e-invoices`, a route the store manager cannot open. `/finance/e-way-bills` is now its own report: its heading, scope line, list and records stay under that route, and the link to e-invoices shows only with `fin.einvoice.view`.
- The ITC review tab was offered to FINEX, who cannot read reviews, and then refused. It is now offered only with `fin.itc_review.view`, and a link to `?tab=itc` falls back to the reconciliation.
- FINEX was offered the GSTR-1/3B JSON export without `fin.gst_return.export`, and the TDS file without `fin.tds_return.export`. Both now follow their grant.
- The CFO holds `fin.gst_recon.export` but was not offered the 2B export, which was tied to the import grant. It now follows the export grant.
- Rematch was tied to the import grant; it now needs `fin.gst_recon.manage`, as the server does.
- The settings link from the registers shows only with `fin.gst_setting.view`, and the reconciliation and returns links only with their own view grants.
- A missing e-invoice, e-way bill, settings version or ITC review showed "No permission" (404). It now says the record does not exist and links back to its list.

**Search and exports.**
- Neither register declared a searchable column, so Search changed nothing. e-Invoices now search the number, the document, the recipient's GSTIN and the IRN; e-way bills search the record, the EWB number, the document and the vehicle.
- Neither register offered Export (no export grant was given to the list). Export now shows with `fin.einvoice.export` or `fin.ewaybill.export`, so FINEX and STOREMGR see none.
- Both list exports and both CSV routes stopped at 100 rows. They now use the shared exporter: every row, filters, search and ticked rows honoured, scope kept, and the audit entry.
- The CSV routes report `x-export-rows`.
- The list exports sit behind `ff.fin.p2307`, like the registers.

**State in the address.**
- **e-Invoices:** the tab is kept, along with the list's search, filters, sort and page. Back from a record restores them, and one tab's search is not carried into another tab. `?new=1` opens the e-way bill form.
- **e-Way bills:** the search, filters and the open record (`?ewb=`) are kept.
- **Reconciliation:** the period, the tab, the category and the open ITC review are kept.
- **Returns:** the period, the tab, the TDS quarter and the TDS/TCS kind are kept.
- **Defaults:** last month, this quarter and the first tab are left out of the address.
- **Tabs:** the arrow keys, Home and End move between them, and each tab names its panel.
- A period after this month, or a quarter that is not one, is said at its field; the page keeps the last good period.

**Questions asked on the page.**
- These used `prompt()`:
  - cancelling an IRN (the remark was not limited to the portal's 100 characters);
  - updating an e-way bill's vehicle and extending it (the remark was copied into the place and silently cut to 50 characters);
  - cancelling an e-way bill;
  - withdrawing a settings version;
  - following up a 2B line or a bill missing in 2B, and accepting a difference;
  - claiming ITC anyway (no minimum; the server needs 10 characters) and withdrawing a review;
  - marking GSTR-1/3B or the TDS statement filed (the ARN or token was not checked).
- Deleting a settings draft happened at once; it now asks first.
- They now open the on-page panel from P641. Its heading takes the focus, the reason is checked with the server's limits, and Not now returns the focus to its button, even when the page hid the button while asking.
- The vehicle update and the extension are a form on the page with the vehicle or the km, the place where the vehicle is now and the reason, each checked. A vehicle changed meanwhile is refused with Reload, and what was typed stays.
- The e-invoice print, the ITC review print, the settings export, the 2B export, the GSTR JSON, the TDS file and the certificates now say "Preparing the file…" and show a failure on the page. Before, failures used `alert()`.

**Forms.** Each form now checks before sending, shows an error summary that takes the focus and links to each field, and keeps what was typed. Server errors for single fields now appear next to their fields; before, the pages passed a string where `Field` expects an error object, so they never showed.
- **New e-way bill:** the document, both GSTINs (shape and check character), the state codes, the PINs, the distance (whole km, 1 to 4000), the HSN and the registration number, as the server checks them. Its heading takes the focus, and a new Not now gives the focus back to New e-way bill.
- **New settings version:**
  - Every field is checked: the date, why it changes (at least 3 characters), the amounts in rupees, whole numbers of at least 1, and up to five alert days.
  - Amounts say they are in rupees (up to two decimals) and the alert days how to type them; the other fields name their unit in their label (days, hours, km).
  - A send that fails after the draft was made changes that draft when tried again (with its version), instead of making a second draft.
  - A new Not now gives the focus back to Propose a new version, and the page says when the version is sent to the CFO.
- **Settings import:** a file that is not exported settings is said on the page; before, it failed without a word.
- **Approval comment** (settings and ITC review): returning or rejecting needs a comment, shown at the field.
- **Tax engine:** the HSN and taxable amount are checked, and the server's line errors are shown at the fields.
- **2B import:** the file is required; Import used to do nothing with no reason given.
- **TDS statement:** the TAN, and for a new challan the BSR code, the date (not after today), the serial and the amount, as the server checks them; the server's challan errors are shown at the fields.

**Reports.**
- The reconciliation, the returns and the TDS statement say which period, GSTIN or quarter (with its dates) they are for, and that amounts are in rupees.
- The returns' totals bar names its period.
- The settings page says which version is in force and from when; the GSP mode reads Sandbox or Production rather than the code.
- On a narrow phone the settings' terms and values stack, so amounts are not broken mid-number.

**Layout.**
- Every control on the five routes is a 44 px target: the list headers and chips, the links, the tabs, the category pills and the actions.
- The 2B file and the settings import are chosen through a button that the file input covers (P651 rule).
- The cards, logs and figure lists use classes in `masters.css` (`gst-*`) instead of inline pixel styles.

No GST or TDS figure, tax rule, IRN or e-way bill rule, validity, paise amount, posting, matching rule, ITC decision, approval band or segregation-of-duties rule changed.

## Checks run

| Check | Result |
|---|---|
| `tests/gst-p661.test.js` | 1 pass, 0 fail (0 of 1 pass on the original server code) |
| `gst-p2307`, `gstrecon-p2308`, `gl-p641`, `ar-p656`, `pm-p651`, `list`, `list-api` unit tests | Pass |
| `i18n-api`, `i18n-lint`, `i18n-words`, `sct-security` | Pass |
| `e2e/gst-p661.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p661-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `gst-p2307`, `gstrecon-p2308` specs (default config, desktop and phone) | Pass (in the 88-test run below) |
| `e2e/gl-p641.spec.js`, `e2e/pm-p651.spec.js`, `e2e/ar-p656.spec.js` (shared `AskPanel` and `masters.css`) with the other finance specs, desktop and phone | 88 pass, 0 fail (run after P666–P670 too) |
| `npm run build`, `tsc --noEmit`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi`, `npm run erp:flag-check` | OK: 5,333 routes, none stale; 281 flags consistent |

The flag catalogue was regenerated: `ff.fin.p2307` is now read in three server places (the list exports), not two. Nothing else in it changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js gst-p661 --trace off
P661_OUT=audit-reports/p661-p665/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p661-probe --trace off
node --test --test-concurrency=1 tests/gst-p661.test.js
```

## Sign-off

- **CLS visual approval: pending.** No approved visual reference exists for these routes, so CLS floorplan defaults were used. The desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `AskPanel` (P641) gained optional limits (minimum, maximum, a one-line reason field and its own message) and now returns the focus to a re-rendered opener. Existing callers keep their behaviour; `gl-p641`, `pm-p651` and `ar-p656` pass.
  - The IRN-due worklist and the ITC review sit inside these routes and are covered by the same changes.
- **Not changed (follow-ups):**
  - The e-way bill and e-invoice registers still have no date-range filter of their own beyond the list's filters.
  - Cancelling an IRN or e-way bill uses one reason code (as before); the remark carries the detail.
- **Next dependency:** P666 onward.
