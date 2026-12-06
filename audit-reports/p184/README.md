# P184 Candidate

The registered route is `/hr/recruitment/candidate`, permission: **none in the registry** (verified intended: HR and interview panel members open it; the service returns basic data to a panel member and answers "does not exist" to anyone else), flag `ff.hr.p0702`. Floorplan Form (object). Source `CandidatePage.jsx` (`useQuery`, `useRun`, `useQueryClient`).

Roles: HRMGR full; a panel member (CM) basic data and feedback, no pay; SE not on a panel: not shown.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p184-before-1280.png) | [After](p184-after-1280.png) |
| Tablet 768 × 1024 | [Before](p184-before-768.png) | [After](p184-after-768.png) |
| Phone 360 × 740 | [Before](p184-before-360.png) | [After](p184-after-360.png) |

Baseline at `0a3037e9` as HRMGR on a selected candidate. No overflow, no axe finding. Findings: back link 18 px; tab not written to the address; no time of reading; Convert to employee could be pressed twice; reject relied on the browser's check; cancelling an interview used a browser prompt dropping a short reason silently.
- Found and fixed during the work: a busy guard first added to every save dropped the second of two back-to-back pre-joining checks (caught by `recruitment.spec`); the guard is now only on one-shot actions.

## Hooks and services traced

- `recruit.candidate` → `GET /hr/candidates/:id` (`accessLevel`, interviews, offers, checks); `recruit.join`, `stage`, `schedule`, `feedback`, `cancelInterview`, `checks`, `prejoining`.

## Changes (no server change, no role or business effect)

- Tab in the address (a hidden tab opens the first); "Read on … at …"; join, reject and cancel cannot be sent twice; reasons under 5 characters said on the page; interview cancel asks inline; notes in en, hi and te. 44 px targets.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-24)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Header = server | HRMGR | on | Name = `GET /hr/candidates/:id` | Pass |
| Tab in address | HRMGR | on | Offer → `tab=offer`, server's offer; reload keeps | Pass |
| Panel member | CM | on | `tab=offer` opens Details; no Offer tab, no pay, no actions | Pass |
| Negative validation | HRMGR | on | Reject "no" refused; server still APPLIED | Pass |
| Interview cancel | HRMGR | on | "no" refused; real reason → server CANCELLED | Pass |
| Not on a panel | SE | on | "That candidate does not exist"; name not shown | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
