# P722–P725 The variance explainer, the monthly close, daily execution intelligence and the morning report

Four BI routes (part 27), one reviewed diff:
- **P722** `/bi/explain` (`VarianceExplainer`, Form, Migrated, `bi.explain.view`, flag `ff.bi.p2708`). Role-aware menu.
- **P723** `/bi/monthly-close` (`MonthlyClose`, Form, Migrated, `bi.monthly_close.view`, flag `ff.bi.p2707`). Role-aware menu.
- **P724** `/bi/execution` (`ExecutionIntelligence`, Report, Migrated, `bi.execution.view`, flag `ff.bi.p2706`). Role-aware menu.
- **P725** `/bi/morning-report` (`MorningReport`, Report, Migrated, `bi.morning_report.view`, flag `ff.bi.p2705`). Role-aware menu.

Each page is its own file (`bi/Explain.jsx`, `bi/MonthlyClose.jsx`, `bi/Execution.jsx`, `bi/MorningReport.jsx`). They reuse the parts of P716–P721:
- `useAct`, `Scroll`, `FormErrors`, `check` and `summary` of `bi/biParts.jsx`;
- the 44 px layout of `masters.css` (the last rule now also names `.bi-why`, `.bi-mc`, `.bi-ex` and `.bi-mr`).

The baseline is `2b5713a4`. The implementation is the commit that adds this report.

## The fixture

All captures use `e2e/bx-fixture.js` (`bxWorld`): one company, the p2701–p2708 flags on, and eleven roles (DIR, CFO, PD, PM, PCMGR, QS, PROCMGR, AUD, SE, SYSADM, X-CLI).
- **HWY** (Highway package 7, project manager PM), sites S1 (Km 12 camp) and S2 (Km 18 camp):
  - control facts and actuals by resource type (material, labour, equipment, other) and two approved CVRs (2026-09, 2026-10). The cost variance is ₹89,000.00 over 7 components, residual 0;
  - last month: an approved DPR at S1 only, a locked attendance period, a reconciled store, an approved CVR, posted costs, an approved cost forecast of two heads (Materials, Labour) and a closed finance period. So its close is 7 of 8 steps done: **DPRs complete** is open, since S2 has no DPR that month;
  - today: approved DPRs at S1 (GSB 42,500 of 40,000 planned; DBM 3,200,000 of 3,000,000) and S2 (GSB 10,000 of 20,000), labour and plant. The capture of today runs as the director (2 sites reporting, 2 BOQ items valued);
  - the day before yesterday: a DPR and attendance at S1, an AR invoice due yesterday (₹4,25,00,000) and a first-aid incident. The director's morning report of yesterday (MR-000001) has 3 exceptions: 0 critical, 2 warning, 1 info, over 9 sections.
- **BLD** (Depot building), site S3, has no records at all. That is no data, not a value of zero.

| Route | Brief | Permission · flag | Floorplan (UI audit) | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/bi/explain` | P722 | `bi.explain.view` · `ff.bi.p2708` | Form, Migrated | DIR, PM, CFO, PD, QS; AUD, X-CLI, SYSADM (denied), PROCMGR (denied, spec) | Pass |
| `/bi/monthly-close` | P723 | `bi.monthly_close.view` · `ff.bi.p2707` | Form, Migrated | PCMGR, PM, QS, PD, DIR; CFO, AUD, X-CLI (denied) | Pass |
| `/bi/execution` | P724 | `bi.execution.view` · `ff.bi.p2706` | Report, Migrated | DIR, PCMGR, PD, PM, QS; CFO, AUD, X-CLI (denied) | Pass |
| `/bi/morning-report` | P725 | `bi.morning_report.view` · `ff.bi.p2705` | Report, Migrated | DIR, CFO, PD, PM, PROCMGR; AUD, X-CLI, SYSADM (denied) | Pass |

Acceptance roles (from `src/server/platform/authz/templates.js`, not changed):
- **P722:**
  - **Readers who export:** the project manager, project director, director, CFO, project controls manager, quantity surveyor, construction, accounts and commercial managers, and planning.
  - **Denied:** the auditor, the client, the administrator and the procurement manager. They are refused from the link, and the route is not in their menu.
- **P723:**
  - **The owner:** the project controls manager (creates, edits, sends, cancels, amends, prints and exports).
  - **Approvers:** the quantity surveyor, then the project manager, then the project director (the chain). The director reads, prints and exports.
  - **Denied:** the CFO, the auditor and the client.
- **P724:**
  - **The owner:** the project controls manager (sees cost, recomputes).
  - **Scoped readers:** the director and the project director see cost; the project manager and the quantity surveyor do not, and are offered no recompute.
  - **Denied:** the CFO, the auditor and the client.
- **P725:**
  - **Owners of the configuration:** the director and the CFO (maker–checker: one proposes, the other decides).
  - **Recipients:** the project director, the project manager, the procurement and commercial managers. Each opens only their own report; another person's report is not found. They read the settings and are told who changes them.
  - **Denied:** the auditor, the client and the administrator.
- **Menu:** see `menu` in `probe-<device>.json`. It matches the grants at baseline and after.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe (`e2e/p722-probe.spec.js`) has 67 entries per size: 55 pages and 12 refusals, before and after.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 223 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 195 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 196 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The small controls at baseline (desktop) were:
- **P722:** the contributors' Open links (34 × 18 px) and the source link; the drill-down's breadcrumb and child links (18–20 px).
- **P723:** the board cards' Open link (34 × 20 px); the checklist's step links (18 px).
- **P724:** the cards' View all links (17 px), the charts' "View as table" and CSV/PNG buttons (24–28 px); the valuation's DPR links (18 px).
- **P725:** the same chart controls, the archive's report numbers (18 px).

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| A record that does not exist shown as *Something went wrong* (project, drill-down record, close, valuation project, report) | 5 | 0 |
| A month or day that is not one shown as *Something went wrong* or a raw pattern message (explain, board, report) | 3 | 0 |
| A date that is not a date replacing the whole execution page with an error (the server answered 500) | 1 | 0 |
| A project or a day with no record shown as ₹0.00 tiles (explain BLD, execution with no capture) | 2 | 0 |
| An empty reason that said nothing (Cancel the close disabled) | 1 | 0 |
| An empty configuration that said nothing on the page (browser bubbles only) | 1 | 0 |
| An export that said nothing on success (explain, valuation, morning report) | 3 | 0 |

## Defects found at baseline and fixed

**P722, the variance explainer:**
- **Scope.** The page now says the figure, the project, the month (or all months to date) and the as-of date, and that amounts are in rupees.
- **No data is not zero.** A project with no control fact showed ₹0.00 for the variance, the explained part and the residual. It now says there is nothing to decompose and shows dashes.
- **Reconciliation.** The contributors table has an "Explained (sum of the components)" row, the residual row and the total row, which equals the total tile. The export holds the same components, the residual and the total (unit test).
- **A month that is not a month** (`period=2026-13`) showed the server's raw pattern message. It is now checked before asking, with **Clear filters**.
- **A project or drill-down record that does not exist** (404) showed *Something went wrong*. It now says so, with the way back (Clear filters, Back to the company).
- **Export** shows that it runs and says what was downloaded. The KPI tabs are a tab list with its panel; the drill links are named after their component.

**P723, the monthly close:**
- **The board:**
  - It now says the projects in scope for the month, the count per column and the as-of time.
  - A start or a send refused by the server (a duplicate start, a stale card) showed nothing useful. It is said in a summary that takes the focus, with **Reload** on a conflict (409). A drop on a column the card cannot move to is said, and nothing is sent.
  - "Send for approval" was disabled with no reason. The card now says it can be sent when every step is done. The card actions are named after their project (the name starts with the visible text).
  - **Undo** shows that it runs and says it worked.
- **A close:**
  - It says the project, month, status and steps done, and how many steps are still open.
  - **Send for approval** with an open step was refused by the server (422) with nothing shown. The summary now names each open step. A close changed meanwhile (409) offers **Reload**.
  - **Withdraw, cancel and amend** were disabled until a reason was typed. They now check the reason (5 to 500 characters) in a summary that takes the focus, and keep what was typed. A success says what was done; an amendment opens its new version.
  - **Print and export** show that they run and say what was downloaded.
  - A close that does not exist (404) showed *Something went wrong*. It now says so, with **Back to the board**.
  - A month in the address that is not a month showed *Something went wrong*. It is now said, with **Last month**.
- **No data is not zero.** A project without an approved cost forecast showed ₹0.00 cost tiles in the MIS. It now says there is no source. A missing percentage shows a dash.
- **Budget Master.** Its tiles are the table's total row (new), and the export holds the same rows.

**P724, daily execution intelligence:**
- **Scope.** The page now says the project, site, date and the sites reporting, and that amounts are at contract rates in rupees and times in India time.
- **No data is not zero.** A day without a capture showed ₹0.00 for work done, planned value, WIP, cumulative and balance work. It now says no approved DPR was captured and shows dashes. Where the snapshot of WIP and balance is from another day, it says which.
- **Reconciliation.** The sites table has a total row equal to the tiles, and the valuation a total row equal to the overview's work done for the project (spec and unit test).
- **A date that is not a date** (`2026-13-45`) made the server answer 500, and the whole page became an error. The server now refuses it as a field (400). The page says so, keeps the filters, and offers **Today**.
- **A project that does not exist** in the valuation (404) showed *Something went wrong*. It now says so, with the way back.
- **Recompute and export** show that they run and say what was queued or downloaded.

**P725, the morning report:**
- **Scope.** The page now says it is the person's own report, with the sections their role sees, from the stored snapshot.
- **Exceptions.** The tile says how many are critical, warning and info, and a list shortened on the page says how many more are in the export.
- **A day after the cut-off or in the future** showed *Something went wrong*. It now says the report of that day cannot be shown, keeps the date in its field, and offers **Today's report**.
- **A report that is not theirs or does not exist** (404) showed *Something went wrong*. It now says a morning report is personal, with today's report and the archive.
- **Export and verify** show that they run and say what was downloaded or checked.
- **The archive:** a backwards range is said before asking; a filtered empty list offers **Clear dates**; the scope line says the count and range; the pager is a named navigation.
- **Settings:**
  - A proposal sent empty showed browser bubbles. The page now checks the role or user (2 to 80 characters), at least one section, the times, a delivery not before the cut-off, and the reason (5 to 500 characters), in a summary that takes the focus, and keeps what was typed. A duplicate or a stale change (409) offers **Reload**.
  - One comment box was shared by every waiting change. Each change now has its own. Reject and return say why they need a comment. A decision says what was done; the requester is told someone else decides.
  - A role that does not configure is told who does.

**Server (one change, shared by P724 and P725).** `src/server/modules/bi/index.js`: the date query of `/bi/execution*` and `/bi/morning-reports*` now refuses a day that is not on the calendar (`2026-13-45`, `2026-02-30`) as a field error. It was carried into date arithmetic, and execution answered 500. No other server code changed.

**Text.** The new screen text is in English, Hindi and Telugu (`why`, `mc`, `ex`, `mr`). The `mr` test checks Telugu for every key.

**Access.** These changes add no role grants and no business rule. Every control follows the server's `can.*` or the grant it already checks.

## Findings for the module owner (not changed here)

1. **The explainer accepts a future month.** `period` is checked only as a pattern, so a month after today answers with empty figures. The page says no data. Refusing it (as the close does) is the server's decision.
2. **The board's as-of time is the client's fetch time.** `GET /bi/monthly-closes/board` returns no as-of time. The board shows the time the page read it.
3. **Every viewer sees the morning-report Settings tab.** Recipients read the configurations and are told who changes them. Hiding the tab is a product decision.
4. **The valuation of a captured project with no work of the day has no items.** The capture writes a row for every project. The page shows no data for it, the same as a day without a capture. A "captured, no work" wording would need the owner's decision.
5. **The execution and close filters list only the server's options.** A project outside the list (from a link) is named "A project not in your list".

## Checks run

| Check | Result |
|---|---|
| `e2e/bi-p722.spec.js` (new), desktop, tablet and phone | 12 pass, 0 fail |
| `e2e/p722-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `e2e/bi-explain.spec.js`, `bi-monthly-close.spec.js`, `bi-execution.spec.js`, `bi-morning-report.spec.js`, `bi-control-tower.spec.js` (desktop, phone) | 10 pass, 0 fail |
| `tests/bi-p722-scope.test.js` (new) | Pass |
| `bi-*`, `ui-v3*` and `i18n*` unit tests | 52 pass, 0 fail |
| i18n coverage (no namespace below its baseline; no new glossary finding) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`bxWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Form, Form, Report, Report, as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The unit test checks:
- **The explainer:** the components add up to the explained part, and with the residual to the total; the CSV export holds each component, the residual and the total; margin balances too; a project with no fact has no figure, and its margin without a CVR is said; an unknown project gives 404, a bad month a field error at `period`, an unknown drill record 404.
- **The close:** the board's columns add up to its cards; a future month is refused at `period`; a second start is 409; a short reason is refused at `reason`; a stale version is 409; open steps are refused (422) with each step's code; the Budget Master's totals are its rows and the MIS cost; a project without a forecast has no rows and no cost source.
- **Execution:** the site rows add up to the tiles; the valuation equals the overview for the project, and its items add up to it; a site filter gives that site's row; a day without a capture has no site and no snapshot; a day not on the calendar is refused at `date` (it was a 500); the quantity surveyor sees no cost and no recompute.
- **The morning report:** the exceptions add up by severity; the snapshot verifies; another person's report is 404; a day not on the calendar and a future day are refused at `date`; a backwards range finds nothing; a delivery before the cut-off and a short reason are refused at their fields; a duplicate request is 409; the requester does not decide; a stale version is 409; another approver approves.
- **Access:** the roles above answer, and the denied roles are refused (403), on each route's API.

The spec covers, at each size:
- **Valid submit:**
  - a close started from the board (then undone), and a close sent for approval after Reload;
  - a morning-report configuration sent for approval, then approved by the CFO;
  - a recompute queued;
  - the explainer, Budget Master, valuation and morning-report exports; the report verified.
- **Untouched draft:**
  - an empty reason on a close is said and the close stays a draft (checked on the server);
  - opening a configuration and cancelling it sends nothing (the waiting changes are counted on the server).
- **Negative validation:**
  - a close reason of 2 characters (what was typed kept);
  - a configuration with no role, no section and no reason, then a delivery before the cut-off (the reason kept);
  - a reject with no comment;
  - a bad month (explainer, board), a date that is not a date (execution) and a future day (report).
- **Conflict and duplicate:**
  - the close of HWY started by someone else while the board shows it not started: refused, Reload moves it to Preparing;
  - the close edited by someone else after the missing DPR came in: the send is refused with Reload, then succeeds;
  - a second configuration of the same role while the first waits: refused, what was typed kept.
- **Restricted role:**
  - the project manager reads the explainer and the settings (told who configures, no proposal offered);
  - the quantity surveyor reads execution without recompute;
  - each denied role above is refused from the menu and the link.
- **Report:** tiles, table totals, the valuation and the server are compared; a project or day with no data shows dashes and says so; a record that does not exist is said with the way back.
- No page scrolls sideways; the main actions are 44 px.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS form and report floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–4 are for the BI owner. Next in the wave: P726–P728 (`/bi/morning-reports`, `/bi/metrics`, `/bi/reports`).
