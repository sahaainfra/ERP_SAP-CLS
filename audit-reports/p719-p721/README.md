# P719–P721 My role dashboard, the dashboard inventory and the leakage & controls tower

Three BI routes (part 27), one reviewed diff:
- **P719** `/bi/role-dashboard` (`RoleDashboard`, Overview, Migrated, no permission in the registry, flag `ff.bi.p2710`). Role-aware menu.
- **P720** `/bi/dashboard-inventory` (`DashboardInventory`, Overview, Migrated, `bi.dashboard_inventory.view`, flag `ff.bi.p2710`). Role-aware menu.
- **P721** `/bi/leakage` (`LeakageTower`, Overview, Migrated, `bi.leakage.view`, flag `ff.bi.p2709`). Role-aware menu.

P719 and P720 share `bi/RoleDashboards.jsx`; P721 is `bi/Leakage.jsx`. They reuse the parts of P716–P718:
- `useAct`, `Scroll`, `FormErrors`, `check` and `summary` of `bi/biParts.jsx`;
- the 44 px layout of `masters.css`.

The baseline is `52daf75c` (P716–P718), with these two files unchanged since then. The implementation is the commit that adds this report.

## The fixture

All captures use `e2e/lk-fixture.js` (`lkWorld`): one company, the p2701–p2703, p2709 and p2710 flags on, and twelve roles (DIR, CFO, PD, PCMGR, AUD, PM, PROCMGR, ACCMGR, SE, ITADM, SYSADM, X-CLI).
- **HWY** (Highway package 7, project manager PM) has the records the detection rules read:
  - two bills of Shree Aggregates with the same bill number and amount (a duplicate invoice);
  - four orders to Deccan Bitumen within a week (a split order), one of them priced above the benchmark;
  - cement in a store untouched for 240 days;
  - an emergency exception of the order-above-budget control.
- **BLD** (Depot building) has no records and so no finding. That is no data, not a value of zero.
- **Controls:** CP-PROC-01 is enforced and CP-INV-02 is observed.
- **Detection:** the rules run as the background job (as the CFO) and raise five open findings, ₹12,28,500 at risk.

| Route | Brief | Permission · flag | Floorplan (UI audit) | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/bi/role-dashboard` | P719 | none (the server's `self`) · `ff.bi.p2710` | Overview, Migrated | PM, SE, DIR, CFO, AUD, X-CLI, SYSADM (all hold it) | Pass |
| `/bi/dashboard-inventory` | P720 | `bi.dashboard_inventory.view` · `ff.bi.p2710` | Overview, Migrated | DIR, AUD, SYSADM, ITADM; CFO, PM, X-CLI (denied) | Pass |
| `/bi/leakage` | P721 | `bi.leakage.view` · `ff.bi.p2709` | Overview, Migrated | CFO, PD, PCMGR, AUD; PM, DIR, X-CLI, SYSADM (denied) | Pass |

Acceptance roles:
- **P719:**
  - The registry declares no permission. The server's `GET /bi/role-dashboard` is `self`, and each card checks its own permission (`ui_widgets.permission_key`).
  - So every role opens its own dashboard, the client and the administrator included. That access was verified, not changed (finding 1).
  - The route is in every role's menu.
- **P720:**
  - **The owners:** the system and IT administrators.
  - **The scoped readers:** the director and the auditor.
  - **Denied:** the CFO, the project manager and the client hold no grant. They are refused from the link, and the route is not in their menu.
- **P721:**
  - **The owners:** the CFO and the project controls manager. They configure rules and act on findings.
  - **The scoped readers:**
    - the project director acts on findings but does not configure rules, and is told so;
    - the auditor reads, decides false positives and rule changes, and is told it does not configure.
  - **Denied:** the project manager, the director, the client and the administrator hold no `bi.leakage.view`. They are refused, and the route is not in their menu (finding 2).
- **Menu:** see `menu` in `probe-<device>.json`.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe has 39 entries per size: 32 pages and 7 refusals, before and after.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 955 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 919 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 859 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The small controls at baseline (desktop) were:
- **P720:** the inventory's Drill links, 26 × 18 px, one per widget (693 over the inventory pages).
- **P719:** each card's Refresh button (28 px) and Open link (17 px).
- **P721:**
  - the tower's links, such as "0 findings to review" and View all;
  - the rules' open counts (8 × 18 px) and the findings' numbers.
- **On every chart:** "View as table" and the CSV and PNG buttons.

The section of each page now carries the `fin-masters` class. The dashboard framework itself (`DashboardView`, shared with other dashboards) is not changed.

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| A finding that does not exist shown as *Something went wrong* | 1 | 0 |
| An empty close of a finding that said nothing (Close disabled until an outcome is chosen) | 1 | 0 |
| An empty rule change that said nothing on the page (browser bubbles only) | 1 | 0 |
| A project with no finding shown as ₹0.00 at risk, 0 overdue, ₹0.00 lost | 1 | 0 |

## Defects found at baseline and fixed

**P719, my role dashboard:**
- The page said whose dashboard it was in the subtitle only. It now states each role's card count and the order of layouts:
  - the person's own copy;
  - then the role default approved in the Dashboard Designer;
  - then the role's layout.
- A role with no layout of its own is told that the common cards are shown.
- The cards' Refresh and Open actions, and the charts' table and export controls, are 44 px.

**P720, the dashboard inventory:**
- **Scope.** The page now says how many of all the widgets it shows, with which module, status and source, and that the export holds them. The as-of time is kept.
- **Reconciliation:**
  - The status tiles now include "No data provider", so OK, to review, retired and no provider add up to the widget tile. The tile says so.
  - The tile, the chart by module and the table's total are the same count. The roles and dashboards tables have totals.
  - "Roles with a dashboard" says its rule: at least 2 usable cards.
- **Filters:**
  - The module list shrank to the modules of the chosen status. Every module is now offered.
  - A filter with no match says so and offers **Clear filters**. Filters are in the address.
- **Decision figures first.** The tiles now come before the chart on every size, so a phone shows them first.
- **Export and scan.** Both show that they run. They then say what was downloaded (the widgets and format), or what the scan read and found, or what refused them. A server without the source files says so instead of showing 0 findings.
- **Tabs.** The views are a tab list with its panel. The Drill links are named after their widget.

**P721, the leakage & controls tower:**
- **Scope and as-of.** The server's as-of time was not shown. The page now says the open findings in scope, the project, and the as-of time, and that amounts are in rupees and times in India time.
- **No data is not zero.** A project with no finding showed ₹0.00 at risk, 0 overdue and ₹0.00 lost. It now says that no finding has been raised in this scope and shows dashes. The project filter names a project that has no finding (it is not in the list), and offers **Clear filters**.
- **Reconciliation.** The value-at-risk tile is the total under the chart by type, and the worklist the tile opens has the same count and value. A finding page past the first shows its own total.
- **Findings:**
  - Filters carry test ids. A filtered empty list offers **Clear filters**.
  - The export shows that it runs and says what it downloaded.
  - The pager is a named navigation.
- **A finding:**
  - One that does not exist (404) showed *Something went wrong*. It now says it is not in the list, with the way back.
  - The page says what the state means and what to do next.
  - A reader who may not act is told who records the outcome.
  - **Take into review** shows that it runs and says it worked. A change by someone else (409) offers **Reload**.
- **The close:**
  - Close was disabled until an outcome was chosen, and the loss and note relied on browser checks.
  - It now checks what the server checks, in a summary that takes the focus and at each field, and keeps what was typed:
    - the outcome;
    - the confirmed loss in rupees (up to two decimals);
    - the note, 5 to 1,000 characters, or 10 for a false positive.
  - A finding changed meanwhile (409) offers **Reload** and keeps the note. A success names the finding and its outcome, or says it went to the auditor.
- **Detection rules:**
  - A change sent empty showed browser bubbles. The page now checks each threshold within its bounds and the reason (5 to 500 characters).
  - "Propose a change" is named after its rule, and a success names the rule.
  - One comment box was shared by every waiting change. Each change now has its own. Reject and return were disabled until the comment was long enough; they now say why in a summary.
  - A decision says what was done. The requester is told someone else decides.
  - **Run the rules now** shows that it runs and says it was queued.
  - A role without `bi.det_rule.configure` is told who proposes and approves.

**Access.** These changes add no role grants and no business rule. Every control follows the server's `can.*` or the grant it already checks. Nothing else changed: no server code, no workflow, the dashboard framework and the other BI pages.

## Findings for the module owner (not changed here)

1. **The role dashboard has no permission in the registry.** It is the server's `self` route, so the client representative and the administrator open it too, each with the cards their own grants allow. This looks intended (each role's own dashboard), and the probe and spec confirm it. If the route should be limited, that is a registry decision.
2. **Finding owners cannot open their findings.**
   - Findings are owned by the project manager or a role (for example the procurement manager), and `GET /bi/findings` and `GET /bi/findings/:id` are open to the owner (`self`, `record`).
   - The page itself offers an owner without the tower only the findings tab. But the route needs `bi.leakage.view`, so the owner is refused at the link the notification sends (`/bi/leakage?tab=findings&id=…`).
   - Letting owners in is a new capability: a route permission or a separate worklist route.
   - Acceptance plan: an owner without `bi.leakage.view` opens their finding from the notification, records the outcome, and sees no tower tiles.
3. **The project filter lists only projects with findings.** A project with none can be reached only by its link (the page names it). A filter of every project in scope would need the projects from the server.
4. **"By project" lists the top 10 projects.** With more than 10 projects, its rows add up to less than the tile. The page says "By project" without saying it is the top 10. A "top 10 of N" from the server would let the page say so.
5. **The inventory's scan is held in memory.** `lastScan` resets when the server restarts ("Not scanned since the server started"). Persisting it is the owner's.
6. **The tower has no export of its own.** Only the findings list exports. The page's figures are its tiles and the chart's table.

## Checks run

| Check | Result |
|---|---|
| `e2e/bi-p719.spec.js` (new), desktop, tablet and phone | 9 pass, 0 fail |
| `e2e/p719-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `e2e/bi-leakage.spec.js`, `e2e/bi-role-dashboards.spec.js` (desktop, phone) | 6 pass, 0 fail |
| `tests/bi-p719-scope.test.js` (new) | Pass |
| `bi-*` and `ui-v3` unit tests | 40 pass, 0 fail |
| `i18n-*` unit tests; i18n coverage (Hindi equal to English, 35,237) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`lkWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Overview, Overview, Overview, as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The unit test checks:
- **The leakage tower:**
  - the value-at-risk tile equals the sum of the chart by type and of the list by project;
  - the open count equals the chart's counts and the worklist's total and value;
  - a project with no finding has 0 open, 0 closed and no false-positive rate (null, not 0 %), and is not in the filter list;
  - the findings export of one rule holds that rule's findings and no other.
- **The close:**
  - a confirmed loss without its amount is refused at `lossAmount`;
  - a short false-positive reason is refused at `resolution`;
  - a stale version gives 409, and an unknown finding gives 404.
- **The inventory:**
  - OK, to review, retired and no provider add up to the widgets, and the chart by module adds up to the table;
  - the covered roles follow the 2-card rule;
  - the "to review" filter narrows the tiles, the chart and the export alike;
  - an unknown module gives nothing;
  - the scan answers.
- **Access:**
  - the role dashboard answers PM, X-CLI and the CFO, with the project manager's own role;
  - the inventory refuses PM, CFO and X-CLI;
  - the tower refuses PM, DIR, SYSADM and X-CLI, and answers AUD.

The spec covers, at each size:
- **Valid submit:**
  - a finding closed as prevented, after Reload;
  - another sent to the auditor as a false positive;
  - a rule change sent for approval, then rejected by the auditor with a comment;
  - the inventory and findings exports;
  - the scan.
- **Untouched draft:** opening a rule change and cancelling it sends nothing (the waiting changes are counted on the server). No form here keeps a server draft.
- **Negative validation:**
  - a close with no outcome, then a loss of 12.345 and a 2-character note (what was typed kept, the field marked);
  - a false positive with a short reason;
  - a threshold above its bound and no reason;
  - a reject with no comment.
- **Conflict:** the project director takes the finding into review while the CFO closes it. The close is refused with Reload, the note is kept, and after Reload the close succeeds.
- **Restricted role:**
  - the auditor and the project director are told the rules are configured by others;
  - the project director is offered no rule change;
  - the CFO, the project manager and the client are refused the inventory, and the project manager, the director, the client and the administrator the tower, from the menu and the link;
  - every role opens its role dashboard from the menu.
- **Overview:**
  - tiles, chart totals, table totals and the worklist are compared with the server;
  - a project with no data shows dashes and says so;
  - filters are in the address and the scope line;
  - the tiles come before the chart;
  - a finding that does not exist is said.
- No page scrolls sideways.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS overview floorplan defaults.

## Next dependency

None blocks these routes. Finding 2 (finding owners refused at their notification link) is for the BI owner. Findings 3 and 4 are for the BI owner too: they need the server to give the projects in scope and the "top N of M".
