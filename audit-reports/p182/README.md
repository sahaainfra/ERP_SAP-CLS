# P182 New Requisition

The registered route is `/hr/requisitions/new`, permission `hr.requisition.create`, flag `ff.hr.p0702`. Floorplan Form. Source `NewRequisitionPage.jsx` (`usePageTitle`, `useQuery`).

Roles: hiring managers (CM, PM, department heads) and HR raise; SE has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p182-before-1280.png) | [After](p182-after-1280.png) |
| Tablet 768 × 1024 | [Before](p182-before-768.png) | [After](p182-after-768.png) |
| Phone 360 × 740 | [Before](p182-before-360.png) | [After](p182-after-360.png) |

Baseline at `0a3037e9` as CM. No overflow, no small target, no axe finding. Findings: every check was left to the server; its refusal was one line of raw keys (`departmentId: …`); a CTC range "from" above "to" and a date before today were not caught on the page; Cancel left without asking even after typing.

## Hooks and services traced

- `recruit.planCheck` → `GET /hr/requisitions/plan-check` (as typed); `reqCreate` / `reqUpdate` / `reqSubmit`.

## Changes (no server change, no role or business effect)

- Checks before sending (department, designation, 1–500 positions, who is replaced, CTC as rupees with from ≤ to, required-by not before today) in a summary with links to each field; server refusals in the same summary; values kept; buttons cannot be pressed twice; Cancel asks only after typing. Pure check exported as `checkRequisition`.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-22)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Untouched | CM | on | Cancel leaves without asking | Pass |
| Negative validation | CM | on | Summary: Department, Designation required; CTC to below from; date before today; nothing sent | Pass |
| Links, values | CM | on | Required-by link focuses its field; CTC values kept | Pass |
| Typed, Cancel | CM | on | Asks; staying keeps values | Pass |
| Valid submit, duplicate press | CM | on | Plan check "Within"; double-click Send → one requisition | Pass |
| Restricted role | SE | on | No access, names `hr.requisition.create` | Pass |
| Three sizes, menu | CM | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
