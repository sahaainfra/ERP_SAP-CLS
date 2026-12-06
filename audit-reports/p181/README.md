# P181 Requisition

The registered route is `/hr/requisitions/requisition`, permission `hr.requisition.view`, flag `ff.hr.p0702`. Floorplan Form (object). Source `RequisitionPage.jsx` (`useQuery`, `useQueryClient`, `/hr/requisitions/`).

Roles: the hiring manager sends, corrects and withdraws their own; HR approves through the workflow; SE has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p181-before-1280.png) | [After](p181-after-1280.png) |
| Tablet 768 × 1024 | [Before](p181-before-768.png) | [After](p181-after-768.png) |
| Phone 360 × 740 | [Before](p181-before-360.png) | [After](p181-after-360.png) |

Baseline at `0a3037e9` as HRMGR. No overflow, no axe finding. Findings: the back link 18 px, Pipeline and Print 24 px on a phone, the pipeline link on the Candidates tab 18 px; tab not in the address; no time of reading; Send could be pressed twice; a short reason relied on the browser's own check; notes ("Done.", "Sent for approval.") English only.

## Hooks and services traced

- `recruit.req` → `GET /hr/requisitions/:id`; `reqSubmit`, `reqWithdraw`, `reqCancel`, `reqAmend`, `reqRemove`; history and compare endpoints; print `GET /hr/requisitions/:id/print` (unchanged).

## Changes (no server change, no role or business effect)

- Tab in the address; "Read on … at …"; actions show "Working…" and cannot be pressed twice; a reason under 5 characters is said on the page and nothing is sent; notes in en, hi and te. 44 px targets.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-21)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Figures = server | HRMGR | on | Doc no., positions = `GET /hr/requisitions/:id` | Pass |
| Tab in address | HRMGR | on | Candidates → `tab=candidates`; stage counts = server; reload keeps it | Pass |
| Valid submit, duplicate press | CM | on | Double-click Send → note, button gone, server SUBMITTED | Pass |
| Negative validation | CM | on | Withdraw with "no" → "at least 5 characters"; server still SUBMITTED | Pass |
| Withdrawal | CM | on | Real reason → "Withdrawn"; server DRAFT | Pass |
| Restricted role | SE | on | No access, names `hr.requisition.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
