# P174 Workforce Dashboard

The registered route is `/hr/workforce`, permission `hr.workforce.view`, flag `ff.hr.p0714`. The floorplan is Overview page. The source is `GatePages.jsx` · `WorkforcePage`, which renders the shared `DashboardView` `ov-workforce`.

Roles: HRMGR, payroll, the workforce supervisor (WSUP), PM, CM, PD, DIR and AUD see it; a site engineer (SE) and an employee (EMP) have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p174-before-1280.png) | [After](p174-after-1280.png) |
| Tablet 768 × 1024 | [Before](p174-before-768.png) | [After](p174-after-768.png) |
| Phone 360 × 740 | [Before](p174-before-360.png) | [After](p174-after-360.png) |

The baseline was captured as HRMGR with two approved employees (head office and a site). No overflow and no axe finding. Findings:
- **Small targets:** 22 under 44 px at 1280 and 768 (card Refresh 38 × 28, "View all" 17 px, site rows 28 px), 11 on a phone.
- Heading and intro were hardcoded English.
- Already present and kept: the site cards first (a phone shows them first), each card's source, time read, unit and drilldown, empty states rather than zeros where nothing is recorded.
- **Recorded for the module owner (shared framework):** the dashboard filters are not in the address.

## Hooks and services traced

- `DashboardView` → `GET /ui/dashboards/ov-workforce`; nine cards (`overviews.js`, `workforce(ctx)`): attendance today and present (attendance today's report and leave), contract labour on site, headcount by site (employee overview), overtime (attendance register), leave liability (leave balances), attrition, HR approvals (workflow) and expiring documents.

## Changes (no server change, no role or business effect)

- 44 px targets for the cards' controls on this route (`hr-overviews.css`, scoped `.hr-ov`); heading and intro in en, hi and te.

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page only reads their figures and changes none of them. Timezone: every date on the page is India time (`dayIST`, `Asia/Kolkata`).

## Acceptance checks (`e2e/hr-pages.spec.js`, FR-14)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Decision metrics first | HRMGR | on | Attendance today, Present, Contract labour first; first on a 360 px phone too | Pass |
| Source and as-of | HRMGR | on | Every card says its source and when it was read | Pass |
| KPI = service | HRMGR | on | Headcount by site rows = `GET /hr/employees/overview` bySite | Pass |
| Drilldown, Back | HRMGR | on | View all → `/hr/employees`; Back → the 9 cards | Pass |
| Restricted roles | SE, EMP | on | No access, names `hr.workforce.view`; no cards | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe violation; menu link present | Pass |

The visual baseline of `/hr/workforce` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `mdm`, `partners`, `rate-analysis`, `employees`, `hr-lifecycle-thread`, `attendance-register`, `attendance`, `design-literals` and the i18n tests: 103 of 103 pass;
- E2E on desktop and mobile: `partner-pages`, `hr-pages`, `partners`, `partners-screenshots`, `employees`, `employees-screenshots`, `gates-p0714`, `mdm` (30 passed; the three-size scenarios skip the mobile project by design).

Visual approval: pending.
