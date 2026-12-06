# P176 Gate

The registered route is `/admin/gate`, permission `hr.gate.view`, flag `ff.hr.p0714`, hidden from menus (opened from Programme Gates). Floorplan Report. Source `GatePages.jsx` · `GatePage` (`useGate`, `useReviewCriterion`, `useSubmitGate`).

Roles: ITADM reviews criteria (`hr.gate.review`); ITADM, DIR and AUD export the PDF (`hr.gate.export`); HRMGR, DIR, SYSADM and AUD read; SE has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p176-before-1280.png) | [After](p176-after-1280.png) |
| Tablet 768 × 1024 | [Before](p176-before-768.png) | [After](p176-after-768.png) |
| Phone 360 × 740 | [Before](p176-before-360.png) | [After](p176-after-360.png) |

The baseline was captured at `0a3037e9` as ITADM on G1 of a new company. No overflow, no axe finding. Findings:
- **Small targets:** 221 under 44 px at 1280/768 (evidence buttons and Met / Not met 28 px, the link back 18 px).
- **Report scope:** the criteria filter was in memory only (lost on reload or Back); no time of reading; no "n of m shown"; a filter with no criterion showed an empty list; the PDF button gave no sign of progress.
- **Text:** facts, badges, "Reviewed by", the no-gate subtitle and the sign-off message were English only.

## Hooks and services traced

- `useGate` → `GET /hr/gates/:code` (`criteria[]` with status, evidence, reviewer; `counts`; `history`; `canReview`, `canExport`).
- `useReviewCriterion` → `POST /hr/gates/:code/criteria/:criterion` (status, note, version, idempotency key); `useSubmitGate` → `POST /hr/gates/:code/submit`.
- Report: `GET /hr/gates/:code/report` (PDF, audited server-side), unchanged.

## Changes (no server change, no role or business effect)

- Criteria filter (Met, Not met, Open) in the address as `criteria=`, kept on reload, a link and Back; "Read on … at … · showing n of m criteria"; a filter with no criterion says so, with **All criteria**.
- The PDF button says "Preparing the report…" and is disabled while it runs; a failure says to press Download again. Scope, file name and audit unchanged.
- Facts, badges, reviewer line, messages in en, hi and te. 44 px targets (scoped `.gate-page`).
- Shared with P175 (same file): the gates list's status badge uses the same translated words; the English-only badge helper was removed.

## Acceptance checks (`e2e/hr-recruit-pages.spec.js`, FR-16)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts = server | ITADM | on | Met of all, not met, open = `GET /hr/gates/G2` | Pass |
| Parent link | ITADM | on | Gate opened from Programme Gates; not in the menu | Pass |
| Filter in address | ITADM | on | Met → `criteria=MET`; rows = server MET criteria; reload and Back keep it | Pass |
| Empty filter | ITADM | on | A status with no criterion is said; All criteria restores | Pass |
| Report | ITADM | on | Download named `gate-G2-report.pdf`; button enabled again | Pass |
| Reader | HRMGR | on | Same criteria from a link; no review or sign-off | Pass |
| No gate chosen | HRMGR | on | Says to open a gate from the list | Pass |
| Restricted role | SE | on | No access, names `hr.gate.view` | Pass |
| Three sizes | ITADM | on | No overflow, 44 px, no axe violation | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page changes none of them. Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P176–P185):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `hr-lifecycle-thread`, `attendance-register`, `attendance`, `employees`, `recruitment`, `gates`, `gates-p0714`, `gates-pack68`, `design-literals` and the i18n tests: 69 of 69 pass;
- E2E on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `employees`, `employees-screenshots`, `recruitment`, `gates-p0714`, `attendance`, `labour`, `partner-pages` (36 passed, 18 skipped: the three-size scenarios skip the mobile project by design);
- the visual baseline of this route (9 images) was regenerated: the old images were taken as SYSADM while the suite signs in as SUPADM, so they were stale before this change.

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
