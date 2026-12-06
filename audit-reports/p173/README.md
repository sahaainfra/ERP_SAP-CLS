# P173 HR Overview

The registered route is `/hr`, permission `hr.employee.view`, flag `ff.hr.p0701`. The floorplan is Overview page (Exception in the page audit). The source is `HrOverviewPage.jsx`: with `ff.ui.p16605` (on in test) the overview of cards `ov-hr` (shared `DashboardView`), and the detailed page at `?view=detail`.

Roles: HR managers (HRMGR) see it; a supervisor sees their team through the directory; a site engineer (SE) and an employee have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p173-before-1280.png) | [After](p173-after-1280.png) |
| Tablet 768 × 1024 | [Before](p173-before-768.png) | [After](p173-after-768.png) |
| Phone 360 × 740 | [Before](p173-before-360.png) | [After](p173-after-360.png) |

The detailed page before the change is in `p173-before-detail-*.png`.

The baseline was captured as HRMGR with three approved employees (two at head office, one at a site) and one waiting for approval. No overflow and no axe finding. Findings:
- **Small targets:** 20 under 44 px at 1280 and 768 (card Refresh 38 × 28, "View all" 17 px, department rows 28 px); 10 on the detailed page.
- **Drilldown did not reconcile:** Joiners said 3, its link opened 4 rows (the one waiting for approval too) → **D-975**, fixed (server drill link only).
- **Detailed page:** its period and location were not in the address; a period ending before it started was sent to the server; no time of reading. Hardcoded English heading and intro.
- **Recorded for the module owner (shared framework, sibling routes):** the overview cards' project, site and period filters are not in the address; the bar chart's category labels are cut ("Head offi…"), with the exact values one click away in **Show as table**.

## Hooks and services traced

- Cards: `GET /ui/dashboards/ov-hr` and its widgets (`src/server/modules/ui/overviews.js`, `hrTile`), each reading `employees.overview` for the dashboard's period; KPI drill = the tile's `to`, "View all" = the card's route with the dashboard filters.
- Detailed page: `useQuery` `["hr","overview",f]` → `GET /hr/employees/overview?from&to&locationType`; `["hr","queue"]` → the HR worklist.
- `employees.overview`: headcount = approved, ACTIVE or NOTICE; joiners = approved with date of joining in the period; leavers = approved, separated or absconded in the period; waiting = SUBMITTED/RETURNED records plus pending changes.

## Changes (no role or business effect)

- Drill links of Joiners, Leavers and On notice keep `filter[recordStatus]=APPROVED` and the chosen location (D-975).
- Detailed page: `from`, `to`, `location` in the address; a period that ends before it starts is refused on the page with no request; "Read at …, joiners and leavers from … to …; headcount, notice and approvals as of now".
- 44 px targets for the cards' controls and the detailed page on this route only (`hr-overviews.css`, scoped `.hr-ov`); heading, intro and the worklist note in en, hi and te.

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page only reads their figures and changes none of them. Timezone: every date on the page is India time (`dayIST`, `Asia/Kolkata`).

## Acceptance checks (`e2e/hr-pages.spec.js`, FR-13)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| KPI = server | HRMGR | on | Headcount 3, Joiners, Leavers, Waiting 1 = `GET /hr/employees/overview` for the card's period | Pass |
| Definition, unit, as-of | HRMGR | on | "Active and on notice", "people · from to to", Updated, Source | Pass |
| Chart vs table | HRMGR | on | People by site: Show as table holds each site's count | Pass |
| Drilldown reconciles | HRMGR | on | Joiners → directory with exactly the card's count (D-975) | Pass |
| Period switch | HRMGR | on | This month → Joiners = the server's count for that period | Pass |
| Detailed page | HRMGR | on | Tiles = server; location SITE in address, = server; reload keeps it | Pass |
| Date boundary | HRMGR | on | From 31-Jan, To 01-Jan → refused, figures unchanged | Pass |
| No data vs zero | HRMGR (empty company) | on | Headcount 0; groups say no one rather than zero rows | Pass |
| Restricted role | SE | on | No access, names `hr.employee.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe violation; menu link present | Pass |

The visual baseline of `/hr` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `mdm`, `partners`, `rate-analysis`, `employees`, `hr-lifecycle-thread`, `attendance-register`, `attendance`, `design-literals` and the i18n tests: 103 of 103 pass;
- E2E on desktop and mobile: `partner-pages`, `hr-pages`, `partners`, `partners-screenshots`, `employees`, `employees-screenshots`, `gates-p0714`, `mdm` (30 passed; the three-size scenarios skip the mobile project by design).

Visual approval: pending.
