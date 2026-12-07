# P177 Employee Directory

The registered route is `/hr/employees`, permission `hr.employee.team.view`, flag `ff.hr.p0701`, in the role-aware menu. Floorplan List report. Source `EmployeeDirectoryPage.jsx` (`useSession`, shared `ListReport`).

Roles: HRMGR and payroll see the company; a supervisor (SE, CSUP…) sees their team as the server scopes it; an employee (EMP) has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p177-before-1280.png) | [After](p177-after-1280.png) |
| Tablet 768 × 1024 | [Before](p177-before-768.png) | [After](p177-after-768.png) |
| Phone 360 × 740 | [Before](p177-before-360.png) | [After](p177-after-360.png) |

Baseline at `0a3037e9` as HRMGR, three approved employees and one waiting. No overflow, no axe finding. Findings:
- **Small targets:** 33 under 44 px (status chips 32 px, sort headers and row links 18 px, links under the list 15 px).
- **State not in the address:** the quick filters were read from the address but never written back; search, sort and page were lost on reload and on Back from an employee.
- **Text:** "New employee" and the empty texts were English only.

## Hooks and services traced

- `ListReport` → `GET /hr/employees?q&sort&page&pageSize&filter[...]` (register `hr.employees`, scoped server-side); export `GET /hr/employees/export?format=` (`x-export-rows`).
- Quick filters are context filters: `filter[status]`, `filter[employmentType]`, `filter[locationType]`.

## Changes (no server change, no role or business effect)

- Quick filters (`status`, `type`, `location`) and the list's own search, sort, page, size and filters (`address` mode, as P169) in the address; a new quick filter starts at page 1.
- "Narrowed to …" with **Clear**; an empty quick-filter result says so.
- 44 px targets for the list's chips, menus, sort headers, pager and row links on this page only (`hr-pages.css`, `.hr-cls`); texts in en, hi and te.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-17)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | List count and rows = `GET /hr/employees` total | Pass |
| Quick filter | HRMGR | on | Site → `location=SITE`; rows = server's 1; said with Clear | Pass |
| Export scope | HRMGR | on | CSV export with the same filter: `x-export-rows` = list total | Pass |
| Search, reload, Back | HRMGR | on | `q=Venkat&type=PERMANENT` kept on reload and on Back from the employee | Pass |
| No match | HRMGR | on | Contract → "No employee matches these filters"; Clear restores all | Pass |
| Supervisor | SE | on | Count = server's team count; no New employee | Pass |
| Restricted role | EMP | on | No access, names `hr.employee.team.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe; menu link present | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
