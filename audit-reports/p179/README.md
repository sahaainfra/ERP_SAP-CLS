# P179 New Employee

The registered route is `/hr/employees/new`, permission `hr.employee.create` (HRMGR only), flag `ff.hr.p0701`. Floorplan Form. Source `NewEmployeePage.jsx` (`usePageTitle`, `useQuery`).

Roles: HRMGR creates; a site engineer (SE) has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p179-before-1280.png) | [After](p179-after-1280.png) |
| Tablet 768 × 1024 | [Before](p179-before-768.png) | [After](p179-after-768.png) |
| Phone 360 × 740 | [Before](p179-before-360.png) | [After](p179-after-360.png) |

Baseline at `0a3037e9` as HRMGR. No overflow, no axe finding. Findings:
- **Small targets:** the six step buttons 28 px.
- **Draft:** an untouched form was stored in the browser; a stored draft was filled in silently on the next visit.
- **Errors:** one sentence "Fill in the fields marked required" with raw keys for server errors; no way to reach the field; a server error on another step was not shown with its step.
- Cancel always asked, even untouched.

## Hooks and services traced

- `employees.check` → `POST /hr/employees/check` (duplicates while typing); `employees.create/update` → `POST`/`PATCH /hr/employees` (idempotency key, version); `employees.submit`; documents on the saved draft.

## Changes (no server change, no role or business effect)

- An untouched form keeps nothing; a kept draft is offered with **Resume** / **Start again** (bank account and Aadhaar never kept).
- Error summary at the top (platform `ff-summary` look), each line a link that focuses its field; server field errors in the same summary, the wizard returns to the step of the first one; values kept.
- Cancel asks only when something was typed; Save buttons cannot be pressed twice. 44 px targets.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-19)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Untouched | HRMGR | on | Nothing stored in the browser | Pass |
| Negative validation | HRMGR | on | Next empty → summary names First name, Gender, Date of birth, Mobile; link focuses Mobile | Pass |
| Values kept | HRMGR | on | Typed first name stays after the error | Pass |
| Kept draft | HRMGR | on | Reload → offered with name; Resume restores; Start again clears | Pass |
| Valid draft, duplicate press | HRMGR | on | Double-click Save → exactly one new draft | Pass |
| Restricted role | SE | on | No access, names `hr.employee.create` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
