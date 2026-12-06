# P180 Manpower Requisitions

The registered route is `/hr/requisitions`, permission `hr.requisition.view`, flag `ff.hr.p0702`. Floorplan List report. Source `RequisitionsPage.jsx` (`useSession`, `ListReport`).

Roles: HR, the director and the auditor see every requisition; a hiring manager (CM, PM…) their own; SE has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p180-before-1280.png) | [After](p180-after-1280.png) |
| Tablet 768 × 1024 | [Before](p180-before-768.png) | [After](p180-after-768.png) |
| Phone 360 × 740 | [Before](p180-before-360.png) | [After](p180-after-360.png) |

Baseline at `0a3037e9` as HRMGR, one approved and one draft requisition. No overflow, no axe finding. Findings: 27 targets under 44 px (chips, sort headers, row links, links under the list 15 px, "Offers" 33 px wide); search, sort and page lost on reload and Back; texts English only.

## Hooks and services traced

- `ListReport` → `GET /hr/requisitions` (scoped); export `GET /hr/requisitions/export`.

## Changes (no server change, no role or business effect)

- The list's search, sort, page, size and filters in the address (`address` mode). 44 px targets; texts in en, hi and te.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-20)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | List count = `GET /hr/requisitions` total | Pass |
| Export scope | HRMGR | on | `x-export-rows` = list total | Pass |
| Search, reload, Back | HRMGR | on | `q=REQ-00001` kept on reload and Back from the requisition | Pass |
| Hiring manager | CM | on | Count = server's count for CM | Pass |
| Restricted role | SE | on | No access, names `hr.requisition.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe; menu link | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
