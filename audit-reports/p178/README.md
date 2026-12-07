# P178 Employee 360

The registered route is `/hr/employees/employee`, permission: **none in the registry** (verified intended: any signed-in person may open it; `?me=1` or no id opens their own record; the service decides what each sees), flag `ff.hr.p0701`. Floorplan Overview page (Exception). Source `Employee360Page.jsx` (`useQuery`, `useFlagOn`, `useRun`, `/workflow/instances/`).

Roles: HRMGR full; a supervisor sees team data (restricted tabs); an employee sees only their own record.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p178-before-1280.png) | [After](p178-after-1280.png) |
| Tablet 768 × 1024 | [Before](p178-before-768.png) | [After](p178-after-768.png) |
| Phone 360 × 740 | [Before](p178-before-360.png) | [After](p178-after-360.png) |

Baseline at `0a3037e9` as HRMGR on an approved employee. No overflow, no axe finding. Findings:
- **Small targets:** the link back to the directory 18 px, "Update skills…" 28 px, Print 24 px on a phone.
- **State:** the tab was read from the address but not written; a reload or Back lost it; no time of reading.
- **Access (verified, unchanged):** another person's record answers "That employee does not exist" for an employee (existence not revealed); an employee with no linked record is told to ask HR.

## Hooks and services traced

- `GET /hr/employees/:id` or `/hr/employees/me` (`accessLevel`, `masked`, `relatedTabs`, `can*`); actions via the employee service and `/workflow/instances/` (approvals tab).

## Changes (no server change, no role or business effect)

- Tab in the address (`tab=`, kept on reload and Back; an unknown or hidden tab opens the first). "Read on … at …" under the header.
- 44 px targets (back link, buttons, link-buttons). No change to what any role sees.
- No KPI tiles on this page: the header figures (department, designation) are checked against the server record.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-18)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Header = server | HRMGR | on | Code · name, department, designation = `GET /hr/employees/:id` | Pass |
| Tab in address | HRMGR | on | Employment → `tab=employment`; reload and Back keep it | Pass |
| Unknown tab | HRMGR | on | `tab=nothing` opens Personal | Pass |
| Other's record | EMP | on | "That employee does not exist"; name not shown | Pass |
| Own, not linked | EMP | on | "not linked to an employee record" | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
