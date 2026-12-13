# P716–P718 The control tower, the executive alerts and the scenario builder

Three BI routes (part 27), one reviewed diff:
- **P716** `/bi/control-tower` (`ControlTower`, Overview, Migrated, `bi.control_tower.view`, flag `ff.bi.p2704`). Role-aware menu.
- **P717** `/bi/exec-alerts` (`ExecutiveAlerts`, which is `ControlTower` opened on its alerts tab; Report, Migrated, `bi.exec_alert.view`, flag `ff.bi.p2704`). Role-aware menu.
- **P718** `/bi/scenarios` (`ScenarioBuilder`, Report, Migrated (partly), `bi.scenario.view`, flag `ff.bi.p2711`). Role-aware menu.

They reuse the parts of P685–P715:
- `FormErrors`, `check` and `summary`;
- `useGlRunner` (as `useAct` in the new `bi/biParts.jsx`, which also reloads the BI queries);
- the 44 px layout of `masters.css`.

The baseline is `fc05bddc` (P713–P715), with the BI code unchanged since then. The implementation is the commit that adds this report.

## The fixture

All captures use `e2e/bi-fixture.js` (`biWorld`): one company, the p2701–p2704 and p2711 flags on, and seven roles (DIR, CFO, PD, PCMGR, PM, X-CLI, SYSADM).
- **Projects:**
  - **RING** (roads, South region) is red on time and cost: SPI and CPI under 1, forecast EAC Rs 485 crore;
  - **TWR** (buildings) is green, forecast EAC Rs 210 crore;
  - **NEW** (buildings) has no certified data.
- **Metrics** are certified: the project controls manager asks and the CFO approves. An evaluation is queued and polled until two alerts are open on RING (EAC growth and low SPI).
- **Scenarios** (P718 only): on RING's forecast the CFO saves "steel +10 %" and "wage +8 %", and keeps a third scenario as an unsaved draft.

| Route | Brief | Permission · flag | Floorplan (UI audit) | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/bi/control-tower` | P716 | `bi.control_tower.view` · `ff.bi.p2704` | Overview, Migrated | DIR, CFO, PD, PCMGR; PM, X-CLI, SYSADM (denied) | Pass |
| `/bi/exec-alerts` | P717 | `bi.exec_alert.view` · `ff.bi.p2704` | Report, Migrated | DIR, CFO, PD, PCMGR; PM, X-CLI, SYSADM (denied) | Pass |
| `/bi/scenarios` | P718 | `bi.scenario.view` · `ff.bi.p2711` | Report, Migrated (partly) | CFO, DIR, PD, PCMGR; PM, X-CLI, SYSADM (denied) | Pass |

Acceptance roles:
- **The owners:** the director and the CFO. They hold every grant, including `bi.exec_alert.configure`.
- **The scoped readers:**
  - the project director and the project controls manager read all three routes and manage alerts;
  - the project director does not configure the early-warning rules, and is told so;
  - the project controls manager runs checks.
- **Denied:** the project manager, the client and the administrator hold no BI grant. They are refused from the link, and the routes are not in their menu.
- **Menu:** all three routes are in the menu of DIR, CFO, PD and PCMGR, and in no other (`menu` in `probe-<device>.json`).

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. The probe has 42 entries per size: 32 pages and 10 refusals, before and after.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 142 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 110 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 124 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

The small controls at baseline were:
- the tabs, filters, Acknowledge, Resolve and Propose buttons;
- the matrix's project links;
- the scenario steps and checkboxes.

On a phone the alert's Source and Task links shrank inside their actions row. They keep 44 px now (`masters.css`, the same rule as the HR pages).

| Outcome per size (desktop, tablet and phone alike) | Before | After |
|---|---|---|
| A project not in the tower shown as *Something went wrong* | 1 | 0 |
| A scenario that does not exist shown as an empty record | 1 | 0 |
| An empty submit that said nothing (disabled Confirm or Save, or a browser bubble only) | 4 | 0 |
| A filter on `/bi/exec-alerts` that moved the page to `/bi/control-tower` | 1 | 0 |

## Defects found at baseline and fixed

**P716, the control tower:**
- **Scope.** The page now says:
  - how many projects are in the reader's scope and which filters apply;
  - that amounts are in rupees and dates are in India time;
  - for a role that may export, what the export holds.

  The KPI definitions, units, the as-of time and the last capture are kept as they were.
- **Missing data is not zero.** A health note says how many projects have no certified data. The matrix shows NEW with dashes and "no certified data", not zeros.
- **Reconciliation.** Each dimension's bar adds up to the projects shown. The EAC tile is the sum of the matrix's EACs. The spec and the unit test compare both with the server.
- **Drill-down.** A project not in the reader's tower (404) showed *Something went wrong*. It now says so and closes back to the matrix.
- **Run and export** show that they run. They then say what was queued or downloaded (the file and its rows), or what refused them.
- **Filters** carry test ids. **Clear filters** is offered on an empty result.

**P717, the executive alerts:**
- **Their own address.** A filter on `/bi/exec-alerts` moved the page to `/bi/control-tower`. It now stays on its route, and the title is "Executive alerts".
- **Scope.** The page says how many alerts it shows and of which status, severity and owner. "Mine only" is a 44 px checkbox row. An empty filtered result offers **Clear filters**.
- **Resolve:**
  - One shared note served every alert. It now opens one form under the table, named after its alert (`aria-expanded`, `aria-controls`).
  - Confirm was disabled while the note was empty. It now checks the note (5 to 500 characters) in a summary that takes the focus and at the note, and keeps what was typed.
- **Acknowledge and Resolve** are named after their alert. A success names the alert and its new state. An alert changed by someone else (409) offers **Reload**.
- **Early-warning settings:**
  - A proposal sent empty showed a browser bubble. The page now checks the threshold (a number), the periods (1 to 6) and the reason (5 to 500 characters).
  - It says that the change waits for another approver.
  - Return and reject need a comment.
  - A role without `bi.exec_alert.configure` is told who configures.

**P718, the scenarios:**
- **Save:**
  - Save and draft were disabled until the form was complete, and said nothing. They now check what the server checks:
    - name 3 to 120 characters;
    - the project;
    - overhead not negative;
    - every driver field.
  - The page moves to the step of the first error. The summary takes the focus and keeps what was typed.
  - A success opens the saved record and says it was saved, or kept as a draft.
- **Conflict.** An edit carries the version opened. A change made by someone else (409) offers **Reload**.
- **Read-only.** Save is offered only with `bi.scenario.create`. Other readers are told who builds scenarios.
- **Record:**
  - A scenario that does not exist (or another user's draft) now says so, with the way back.
  - The action form checks the assignee and the note. Sharing checks the users.
  - Each says what it did.
- **List and comparison:**
  - The list says its scope and totals the EAC changes listed.
  - The comparison says what it compares. Its change row is the server's.
  - The export says what it downloaded, or what refused it.
  - A comparison with nothing chosen says so.
- The scenario steps and checkboxes are 44 px. The tables are named regions the keyboard can scroll.

**Access.** These changes add no role grants and no business rule. Every control follows the server's `can.*` or the grant it already checks. Nothing else changed: no server code, no workflow, no other BI page.

## Findings for the module owner (not changed here)

1. **The executive alerts have no export.** `/bi/control-tower/export` covers the portfolio only. An alert export would be a new capability.
2. **The scoped consumer is not distinct.** DIR, CFO, PD and PCMGR hold the same view grants on all three routes, and the project manager holds none. The brief's role-scoped drilldown can therefore only be told apart by the project scope, not by the role.
3. **Project-scoped grants and the development identity.** As in P709–P715, project scope was checked on the service (`tests/bi-p716-scope.test.js`).
4. **The comparison export has no gate of its own.** It follows `bi.scenario.view`. A separate export grant would be the owner's to add.
5. **The filters have no project or text search.** The tower filters by region, sector and project manager only.

## Checks run

| Check | Result |
|---|---|
| `e2e/bi-p716.spec.js` (new), desktop, tablet and phone | 9 pass, 0 fail |
| `e2e/p716-probe.spec.js` before and after, desktop, tablet and phone | Pass (tables above) |
| `e2e/bi-control-tower.spec.js`, `e2e/bi-execution.spec.js` (desktop, phone) | 4 pass, 0 fail (the resolve and settings steps now use the forms under the tables) |
| `tests/bi-p716-scope.test.js` (new) | Pass |
| `bi-*` and `i18n-*` unit tests | 42 pass, 0 fail |
| i18n coverage (Hindi equal to English, 35,158) and hard-coded text (785, no growth) ratchets | Pass |
| E2E isolation audit | 0 writes into company 1 (`biWorld` counted as a world with its own company) |
| UI page audit (`node scripts/ui_v3_audit.mjs --check`) | Up to date: Overview, Report, Report (partly), as the briefs give them |
| `npm run build`, scoped ESLint | Pass |

The unit test checks:
- each dimension's counts add up to the matrix total;
- the EAC tile equals the sum of the matrix EACs;
- the no-data project has null metrics and no RAG, not zeros;
- the sector filter gives two projects, and the export's row header says 2;
- the project manager is refused the tower, the alerts and the scenarios (403);
- the project director is not listed the CFO's draft, and comparing with it gives 404;
- the comparison export holds both scenarios.

The spec covers, at each size:
- **Valid submit:**
  - an alert acknowledged, and another resolved with a note;
  - an early-warning change proposed;
  - a scenario saved with its drivers, and the action on it;
  - the portfolio and comparison exports.
- **Untouched draft:** opening the builder and moving between its steps sends nothing and saves no scenario.
- **Negative validation:**
  - a resolve with no note;
  - an empty settings proposal;
  - a scenario with no name or project;
  - a driver out of range (sent back to its step);
  - an empty action.
- **Conflict:**
  - an alert acknowledged elsewhere is refused with Reload;
  - a scenario edited elsewhere is refused with Reload.
- **Restricted role:**
  - the project director is told the settings are configured by others;
  - the project director does not see the CFO's draft;
  - the project manager, the client and the administrator are refused all three routes from the menu and the link.
- **Overview and report:**
  - tiles, health and bars are compared with the matrix and the server;
  - no data is told apart from zero;
  - a filter is in the address and in the scope line;
  - a project not in the tower and a scenario that does not exist are both said.
- No page scrolls sideways.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots follow the CLS overview and report floorplan defaults.

## Next dependency

None blocks these routes. Findings 1 and 4 (an alert export, a comparison export gate) are for the BI owner.
