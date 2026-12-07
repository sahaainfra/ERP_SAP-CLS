# P183 Candidate Pipeline

The registered route is `/hr/recruitment`, permission `hr.candidate.view` (DIR, HRMGR, AUD), flag `ff.hr.p0702`. Floorplan Form (board). Source `CandidatePipelinePage.jsx` (`useQuery`, `useQueryClient`).

Roles: HR moves and rejects; DIR and AUD read; a construction manager has no access to the board.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p183-before-1280.png) | [After](p183-after-1280.png) |
| Tablet 768 × 1024 | [Before](p183-before-768.png) | [After](p183-after-768.png) |
| Phone 360 × 740 | [Before](p183-before-360.png) | [After](p183-after-360.png) |

Baseline at `0a3037e9` as HRMGR with candidates in Applied, Screened and Selected. No overflow, no axe finding. Findings: candidate name links 23 px, links under the board 15 px; only `requisitionId` was read from the address and never written; the name search hit the server on every key and was lost on reload and Back; Reject used a browser prompt that dropped a short reason silently; a move could be sent twice.

## Hooks and services traced

- `recruit.board` → `GET /hr/candidates/board?requisitionId&q`; `recruit.stage` → `POST /hr/candidates/:id/stage` (version, reason, undo).

## Changes (no server change, no role or business effect)

- Requisition and name in the address (`requisitionId=`, `q=`), the search waits 300 ms; "n candidates shown"; Reject asks for the reason on the page (≥ 5 characters, said before sending); moves disabled while one is in flight. 44 px targets.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-23)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Shown and each column's count = `GET /hr/candidates/board` | Pass |
| Filters in address | HRMGR | on | `requisitionId=…&q=Vikram` kept on reload and Back from the candidate | Pass |
| Move | HRMGR | on | Applied → Screened | Pass |
| Reject, negative | HRMGR | on | "no" refused on the page; server still SCREENED | Pass |
| Reject | HRMGR | on | Real reason → Rejected column; server REJECTED | Pass |
| Restricted role | CM | on | No access, names `hr.candidate.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
