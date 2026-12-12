# P671–P675 Forecast reports, project P&L, profitability, treasury and cash reports

Five routes, one reviewed diff:
- **Forecast reports** (the EAC trend and the forecast variance) are in `ForecastPages.jsx` beside the P670 workbench (part 23.11, flag `ff.fin.p2311`).
- **Project P&L and profitability** share `PlPages.jsx` (part 23.12, flag `ff.fin.p2312`).
- **Treasury and cash reports** share `TreasuryPages.jsx` (part 23.13, flag `ff.fin.p2313`).

All five reuse the finance form helpers from P638 (`FormErrors`, `check`, `keepInAddress`), the on-page question and download helpers from P641 (`AskPanel`, `DownloadButton`, `useDownload`), and the shared page parts from P666 (`pageParts.jsx`: keyboard tabs, month and date checks, a value kept in the address, the decision panel, the missing-record state).

The baseline is `255e5bdd` (P661–P670 complete). The implementation is `09eaa3d2`.

All captures use the synthetic world in `e2e/pl-fixture.js` (`plWorld`). It builds on the P666 world (`e2e/fa-fixture.js`: two towers with their contracts, budgets, cost facts and last month's books) and adds:
- **Forecast reports:** Tower A's forecast of last month sent by the quantity surveyor and approved by the project controls manager, the PM and the project director, so the trend and the variance have a row.
- **Project P&L:** last month's snapshot of Tower A made by the accounts manager (a draft); Tower B without a snapshot.
- **Treasury:** an HDFC current account with ₹1 crore of capital and ₹30 lakh received on Tower A this month, and ₹12 lakh paid on Tower A; this week's 13-week cash forecast prepared by the accounts manager (a draft); nothing published yet.

Everything the people do goes through the API as the people who may do it; the bank account and its journals are rows put in the database. The flags `ff.fin.p2311`, `ff.fin.p2312` and `ff.fin.p2313` are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/forecast-reports` | P671 | `fin.forecast.view` · `ff.fin.p2311` | Form | CFO, ACCMGR, QS, PD, SE (denied) | Pass |
| `/finance/project-pl` | P672 | `fin.pl.view` · `ff.fin.p2312` | Form | ACCMGR, CFO, PM, AUD, SE (denied) | Pass |
| `/finance/profitability` | P673 | `fin.pl.view` · `ff.fin.p2312` | Overview page | CFO, ACCMGR, PM, AUD, SE (denied) | Pass |
| `/finance/treasury` | P674 | `fin.cash_forecast.view` · `ff.fin.p2313` | Form | ACCMGR, CFO, AUD, DIR, PM (denied), SE (denied) | Pass |
| `/finance/cash-reports` | P675 | `fin.cash_curve.view` · `ff.fin.p2313` | Form | CFO, ACCMGR, PM, SE (denied) | Pass |

The acceptance roles CFO and ACCMGR were checked on every route. The finance maker (FINEX) holds none of these five grants, so the roles that do were used instead: QS and PD, who prepare and approve forecasts; PM, who reads the P&L of their projects and the cash curve only; AUD, who reads and exports; DIR, who reads the cash forecast without Export; and SE, who holds none of them.

The routes open from the menu and by direct link. Every probe opens each route by its link; the spec moves between them through the page links (a profitability project opens its P&L, a P&L opens its snapshot, the treasury opens its forecast).

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include the EAC trend of Tower A, Tower A's and Tower B's P&L, the drill-down, the snapshot and a missing snapshot, the facilities, the payment priority, the forecast list, the cash forecast and a missing one, the cash curve and the variance. Each role's results are in `probe-<device>.json`.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 85 → 4 (see below) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 42 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 42 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The four desktop controls left are the shell's breadcrumb Home link and Add to favourites button, twice each, on the missing snapshot and the missing forecast. They are page chrome outside the route: when a record is missing the probe measures the whole `main` area, because there is no route section to scope to. Before the change those two pages showed No permission and were counted as refusals, so they were not measured. Every role and route is otherwise the same in both runs: 34 pages; 8 refusals before, now 6 refusals and the 2 missing records.

The controls under 44 px at baseline were the header links to the sibling pages, the back links, the record links and the overview's View all link (18–20 px high) at every size, and on desktop also the charts' Show as table, CSV and PNG buttons (28 px).

The first result run found 4 axe violations on the profitability overview: the segment list carried the tab panel's role, so its items had no list. The panel is now a wrapper around the list, and the run above has none.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- A missing P&L snapshot or cash forecast (404) showed "No permission". It now says the record does not exist and links back to the project P&L or the treasury.
- The cash forecast offered Export to every role that could read it, and the server refused it without `fin.cash_forecast.export` (the director). Export now shows only with that grant.
- The cash reports offered the variance tab to the PM and the project director, who hold `fin.cash_curve.view` only, and then refused it inside the tab. The variance, which reads the published forecast, is offered only with `fin.cash_forecast.view`; a role with the curve alone sees the curve without tabs.
- The header links to the sibling page (Cash Reports from the treasury, Treasury from the cash reports, the forecast workbench from the reports) show only with that page's view grant.

**State in the address.**
- **Forecast reports:** the tab, the variance month and the trend's project are kept; one tab's value is not carried into the other.
- **Project P&L:** the project, the month and the column (month, year to date, to date, budget, forecast) are kept.
- **Profitability:** the dates and the segment (sector, region, client) are kept.
- **Treasury:** the tab (position, facilities, priority, forecasts); on a forecast, the scenario, the tab (weeks, lines, sources, history) and the week opened.
- **Cash reports:** the tab and the curve's project.
- Defaults (last month, this financial year, the first tab, the base scenario) are left out of the address, and every value survives a reload. The tabs follow the arrow keys, Home and End, and each names its panel.
- A month after this one, a date after today or a range that ends before it starts is said at its field, and the page keeps the last good value. Before, the profitability dates were sent as typed and a reversed range failed the whole page with the server's error.

**Each report says its scope.** The variance names its month and how many projects; the trend how many forecasts; the P&L the project, the month and the year it counts from; the drill-down its dates; the overview its dates and how many projects; the cash curve its project and months. Each says amounts are in rupees.

**Questions asked on the page.**
- Removing a manual adjustment and removing a critical supplier used `prompt()`, and a reason under 5 characters was dropped without a word. They now open the on-page panel from P641: its heading takes the focus, the reason is checked, and Not now returns the focus to its button.
- The P&L snapshot print and the cash forecast print and export used `alert()` on failure. They now say "Preparing the file…" and show a failure on the page.

**Forms** (the Form floorplan). Each now checks before sending, shows an error summary that takes the focus and links to each field, keeps what was typed, and shows the server's field messages at their fields.
- **Adjustment:** the date must fall in the forecast's weeks (the field shows the range), the amount is in rupees above nil, and the reason has at least 5 characters, as the server checks them. Before, a date outside the weeks reached the server and its message was shown far from the field.
- **Facility:** the bank's name, a limit above nil, amounts in rupees, and for a term loan with an instalment, its day from 1 to 28. Before, one message ("Give the bank and the limit") covered everything and the instalment day was checked only by the server. The form's heading takes the focus, and Not now gives the focus back to Add a facility.
- **Critical supplier:** the supplier and the reason are said at their fields; before, the button was disabled without saying why.
- **Units:** the amount fields say they are in rupees and the instalment day its range.
- **Cash curve project:** while the projects load, the list waits (disabled) instead of showing a number box that is then swapped for the list; the number box is offered only if the projects cannot be read.

**Overview** (P673). The KPI definitions, units and drill-downs are unchanged. On a phone the decision figures (revenue, gross margin, operating profit, loss-making projects) and the loss-making list come before the dates. Each project opens its P&L for the range's last month (last month, when the range runs into this month). The chart keeps its exact-value table.

**Layout.**
- Every control on the five routes is a 44 px target: the chart's table, CSV and PNG buttons, the header links, the P&L lines and the record links.
- A figure below nil is red and bold, and is also named in words for a screen reader.
- On a phone, the forecast's four actions and the treasury's Prepare are not pinned, so they do not sit over the adjustment, facility or supplier fields above the keyboard. The adjustment and facility forms and the drill-down's Close are not pinned over a page that already has a pinned bar.
- The cards and lists use classes in `masters.css` instead of inline pixel styles.

No P&L figure, margin, overhead masking, snapshot rule, forecast figure, scenario, cash line, priority order, paise amount, posting, approval band or segregation-of-duties rule changed. No server code changed.

## Checks run

| Check | Result |
|---|---|
| `e2e/pl-p671.spec.js`, desktop, tablet and phone | 15 pass, 0 fail; P675 repeated three times at each size, 9 pass |
| `e2e/p671-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `pl-p2312`, `cf-p2313`, `fc-p2311` specs (desktop and phone) | 6 pass, 0 fail |
| `pl-p2312`, `cf-p2313`, `fc-p2311`, `architecture`, `sct-security`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests | Pass |
| `npm run build`, `tsc --noEmit`, scoped ESLint | Pass |
| `npm run erp:route-check`, `npm run erp:openapi`, `npm run erp:flag-check` | OK: 5,333 routes, none stale; 281 flags consistent |

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pl-p671 --trace off
P671_OUT=audit-reports/p671-p675/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p671-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved visual reference exists for these routes, so CLS floorplan defaults were used. The desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `masters.css` gains the row, negative-figure, P&L line and unpinned-on-phone classes; they are scoped to these pages' classes and change no other page.
  - In `ForecastPages.jsx` only the reports changed (the trend, the variance and their page); the P670 workbench did not.
  - The P651 upload's focus ring in `masters.css` now uses the 2 px space token instead of two literal `2px` (it looks the same). The design-literals ratchet (`tests/design-literals.test.js`) failed on main because of them, and passes now.
  - The new browser specs and probes of P661–P675 start with a `// Parts …` line, so the test catalogue maps them to their parts. `tests/tst-catalogue.test.js` already failed on main (fewer than nine in ten tests belong to a part, and fewer than six in ten name a requirement). With these lines the part share is 0.8952 against 0.8946 on main. The requirement share is 0.5955 against 0.5988 on main: the CLS briefs number no requirements, so their tests name none. Raising both shares means tagging older files that these briefs do not own, which is left to the catalogue's owner.
- **Not changed:** no new capability was added.
- **Next dependency:** P676 onward.
