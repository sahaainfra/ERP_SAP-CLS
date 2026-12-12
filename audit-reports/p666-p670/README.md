# P666–P670 Asset register, asset accounting, revenue recognition, project accounts and cost forecasts

Five routes, one reviewed diff:
- **Asset register and asset accounting** share `AssetPages.jsx` and the fixed-asset service (part 23.09, flag `ff.fin.p2309`).
- **Revenue recognition and project accounts** share `ProjectAccountingPages.jsx` (part 23.10, flag `ff.fin.p2310`).
- **Cost forecasts** is the workbench in `ForecastPages.jsx` (part 23.11, flag `ff.fin.p2311`). The forecast reports in the same file belong to P671.

All five reuse:
- the finance form helpers from P638 (`FormErrors`, `check`, `keepInAddress`);
- the on-page question and download helpers from P641 (`AskPanel`, `DownloadButton`, `useDownload`);
- the list, export and record patterns from P651, P656 and P661.

The small helpers the five pages had each kept privately (the month and date checks, keyboard tabs, the key–value rows, the decision panel, a value kept in the address) are in one new shared file, `pageParts.jsx`.

The baseline is `66e27b3d` with the P661–P665 change (`2ca1ad91`). The implementation is `7c24b724` and `33f02236`.

All captures use the synthetic world in `e2e/fa-fixture.js` (`faWorld`). It is a fresh company with the 2026-27 financial year and two projects (Tower A and Tower B), each with an approved main contract, holding:
- **Fixed assets:**
  - an excavator (₹42,00,000, earthmoving), capitalised from its capex bill by the accounts manager, approved by the CFO and in use on Tower A;
  - a concrete mixer (₹6,50,000), capitalised by the finance executive and waiting for the CFO;
  - a third capex bill (a tower crane, ₹85,00,000) not yet capitalised;
  - last month's depreciation not yet run.
- **Revenue recognition:**
  - Tower A (contract ₹10 crore, budget ₹8 crore, cost ₹2 crore and billing ₹3 crore last month), recognised by the project controls manager for last month and waiting for the accounts manager;
  - Tower B (contract ₹5 crore, budget ₹4 crore, cost ₹1 crore), not yet recognised.
- **Cost forecasts:** the cost facts of both towers (budget, commitments, last month's actuals); Tower A's forecast of last month prepared by the quantity surveyor (a draft); Tower B without a forecast.

The flags `ff.fin.p2309`, `ff.fin.p2310` and `ff.fin.p2311` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/assets` | P666 | `fin.asset.view` · `ff.fin.p2309` | List report | ACCMGR, CFO, FINEX, AUD, PM, SE (denied) | Pass |
| `/finance/asset-accounting` | P667 | `fin.asset.view` · `ff.fin.p2309` | Form | ACCMGR, CFO, FINEX, SE (denied) | Pass |
| `/finance/revenue-recognition` | P668 | `fin.revenue_recognition.view` · `ff.fin.p2310` | Form | PCMGR, ACCMGR, CFO, PM, AUD, SE (denied) | Pass |
| `/finance/project-accounts` | P669 | `fin.project_ledger.view` · `ff.fin.p2310` | Form | ACCMGR, CFO, PM, AUD, SE (denied) | Pass |
| `/finance/cost-forecasts` | P670 | `fin.forecast.view` · `ff.fin.p2311` | Form | QS, PCMGR, ACCMGR, CFO, SE (denied) | Pass |

The acceptance roles CFO and ACCMGR were checked on every route, with the finance maker (FINEX) where it holds the route. The roles that prepare the record were added where they own it (PCMGR for recognition, QS for forecasts), PM where it reads its own projects, AUD for read and export, and SE, who holds none of these grants.

The routes open from the menu and by direct link. Every probe opens each route by its link, and the spec moves between records through the page links and Back.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include one asset in use, the mixer waiting for the CFO, a missing asset, the verification tab, the capitalise, depreciation, Schedule III and tax-block steps, the recognition records and one record, a missing recognition, the project trial balance, WIP and overheads, one forecast and a missing forecast. Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 191 → 6 (see below) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 124 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 49 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The six desktop controls left are the shell's breadcrumb Home link and Add to favourites button, twice each, on the three missing records. They are page chrome outside the route: when a record is missing the probe measures the whole `main` area, because there is no route section to scope to. Before the change those three pages showed No permission and were counted as refusals, so they were not measured. Every role and route is otherwise the same in both runs: 43 pages; 8 refusals before, now 5 refusals and the 3 missing records.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A missing asset, recognition or forecast (404) showed "No permission". It now says the record does not exist and links back to its register.
- The asset-accounting steps were offered to every role that could open the route and then refused inside the step. Capitalise now needs `fin.asset.create` and the other steps `fin.depreciation.view`; a role with neither sees No permission. Running the depreciation needs `fin.depreciation.run` and starting a verification `fin.asset.verify`, as the server requires.
- Export was offered on the recognition list, the project trial balance, WIP and the overheads without their export grants, and the asset register offered none. They now follow `fin.revenue_recognition.export`, `fin.project_ledger.export` and `fin.asset.export`.
- The forecast workbench now says which month it shows and, for a role that only reads forecasts (such as the accounts manager), that it is read-only; New is offered only with `fin.forecast.create`.

**Search and exports.**
- The asset register declared no searchable column, so Search changed nothing. It now searches the number, the description, the custodian, the class and the project.
- The asset, recognition and forecast exports stopped at 100 rows. They now use the shared exporter (every row, filters, search and ticked rows honoured, scope kept, the audit entry) and the CSV routes report `x-export-rows`.
- The three list exports sit behind their pages' flags.

**State in the address.**
- **Asset register:** the tab, the list's search, filters, sort and page, and the open verification are kept; Back from an asset restores them, and one tab's search is not carried into another.
- **Asset accounting:** the step, the depreciation month and the financial year are kept.
- **Revenue recognition:** the tab and the month of the list are kept.
- **Project accounts:** the tab, the project, the dates of the trial balance, the WIP month and the overhead dates are kept.
- **Cost forecasts:** the month of the list is kept.
- Defaults (last month, this year, the first tab or step) are left out of the address. The tabs follow the arrow keys, Home and End, and each names its panel.
- A month after this one, a date that is not one or a range that ends before it starts is said at its field; the page keeps the last good value.

**Questions asked on the page.**
- These happened at once or used `prompt()`: posting the depreciation, closing a verification, removing a tax opening, deleting, withdrawing, cancelling and amending a recognition or a forecast, and posting the overhead catch-up.
- They now open the on-page panel from P641. Its heading takes the focus, a reason is checked with the server's limits where one is needed, and Not now returns the focus to its button.
- The asset, recognition and forecast prints and the exports now say "Preparing the file…" and show a failure on the page. Before, failures used `alert()`.

**Forms.** Each form now checks before sending, shows an error summary that takes the focus and links to each field, and keeps what was typed.
- **Transfer, disposal, the verification scan, capitalisation and the tax openings:** each field is checked as the server checks it (amounts in rupees, dates not after today, the project, the reason). The capitalisation's server message about the source bill reaches the source field.
- **The recognition run:** the month, the project, a survey percentage from 0 to 100 and the note.
- **The forecast line:** the cost code and amounts; a manual line needs its amount and its note.
- **The forecast header:** the pending variation needs its note, as the server requires.
- **Newer versions:** a transfer, a recomputed recognition or a forecast header that meets a newer version is refused with Reload, and what was typed stays. The header form no longer remounts on a new version, so it keeps its values.
- **Server field messages** now reach their fields on every page that uses `useGlRunner` (below).

**Layout.** Every control on the five routes is a 44 px target. The cards and lists use the `masters.css` classes from P661 instead of inline pixel styles.

No asset value, depreciation rule, recognition method or percentage, WIP or overhead allocation, forecast figure, paise amount, posting, approval band or segregation-of-duties rule changed.

## Checks run

| Check | Result |
|---|---|
| `tests/fa-p666.test.js` | 1 pass, 0 fail (fails on the original server code: the description is not searched) |
| 34 unit files: `fa-p2309`, `pa-p2310`, `fc-p2311`, `gl-p641`, `gst-p661`, `ar-p656`, `pm-p651`, `list`, `list-api`, `i18n-api`, `i18n-lint`, `i18n-words`, `sct-security`, `sct-authz-matrix`, `architecture` and the other finance files | Pass |
| `e2e/fa-p666.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p666-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `fa-p2309`, `pa-p2310`, `fc-p2311` specs and the other 21 finance specs (default config, desktop and phone) | 88 pass, 0 fail |
| `npm run build`, `tsc --noEmit`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi`, `npm run erp:flag-check` | OK: 5,333 routes, none stale; 281 flags consistent |

The flag catalogue was regenerated: `ff.fin.p2309`, `ff.fin.p2310` and `ff.fin.p2311` are each read in one more server place (the list exports). Nothing else in it changed.

`e2e/fa-p2309.spec.js` was updated by one line: the depreciation run is now confirmed on the page.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js fa-p666 --trace off
P666_OUT=audit-reports/p666-p670/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p666-probe --trace off
node --test --test-concurrency=1 tests/fa-p666.test.js
```

## Sign-off

- **CLS visual approval: pending.** No approved visual reference exists for these routes, so CLS floorplan defaults were used. The desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `useGlRunner` (`JournalsPage.jsx`) read the server's field messages from `e.errors`, but the API client gives them as `e.details`. No server field message reached its field on the 23 finance pages that use it. It now reads both. Every finance spec passes after the change (88 tests).
  - `pageParts.jsx` is new and used by these five pages and by P671–P675.
  - The IRN-due worklist's Open link (P661) is a 44 px button on a phone.
- **Not changed:** no new capability was added. The figures, the posting and the approval routes are as they were.
- **Next dependency:** P671–P675 (forecast reports, project P&L, profitability, treasury and cash reports).
