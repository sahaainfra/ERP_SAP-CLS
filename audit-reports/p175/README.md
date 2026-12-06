# P175 Programme Gates

The registered route is `/admin/gates`, permission `hr.gate.view`, flag `ff.hr.p0714`. The floorplan is Report. The source is `GatePages.jsx` · `GatesPage` (`useGates`).

Roles: the IT administrator reviews criteria (`hr.gate.review`); HRMGR, DIR, SYSADM and AUD read; DIR, ITADM and AUD export a gate's PDF report on its own page; a site engineer (SE) has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p175-before-1280.png) | [After](p175-after-1280.png) |
| Tablet 768 × 1024 | [Before](p175-before-768.png) | [After](p175-after-768.png) |
| Phone 360 × 740 | [Before](p175-before-360.png) | [After](p175-after-360.png) |

The baseline was captured as ITADM in a new company (four open gates G1–G4). No overflow and no axe finding. Findings:
- **Small targets:** 6 under 44 px at 1280 and 768 (the gate links 23 px), 4 on a phone.
- **No report scope:** no totals across gates (criteria met of all, not met, open, passed), no time of reading, no way to narrow by status; hardcoded English subtitle, progress labels and "not met / open" counts.

## Hooks and services traced

- `useGates` → `GET /hr/gates` (`hr.gate.view`): `[{code, name, status, counts: {met, notMet, open, total}, passedAt}]`; each gate opens `/admin/gate?code=` (criteria review, sign-off, the audited PDF report `GET /hr/gates/:code/report`, unchanged).

## Changes (no server change, no role or business effect)

- A status (Open, With the reviewers, Returned, Passed) narrows the gates, with each status's count; it is in the address (`status=`), kept on reload and on Back from a gate.
- Totals of what is shown: gates, passed, criteria met of all, not met, open; "Read on … at …".
- A status no gate has is said with **All gates**.
- 44 px targets; subtitle, statuses, totals, counts and progress labels in en, hi and te.

The gate report (PDF) stays on the gate's page with its scope and audit; no export was added here.

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes; this page only reads their figures and changes none of them. Timezone: every date on the page is India time (`dayIST`, `Asia/Kolkata`).

## Acceptance checks (`e2e/hr-pages.spec.js`, FR-15)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Totals = server | ITADM | on | Gates, met of all, not met, open, passed = the sums of `GET /hr/gates` | Pass |
| Status in address | ITADM | on | Open → `status=OPEN`; gates and totals of that status | Pass |
| Reload, Back | ITADM | on | Reload keeps it; open a gate → Back → same gates | Pass |
| Empty result | ITADM | on | Passed → "No gate is Passed now", totals 0; All gates → every gate | Pass |
| Reader | HRMGR | on | Reads the same gates from a link | Pass |
| Restricted role | SE | on | No access, names `hr.gate.view` | Pass |
| Three sizes, menu | ITADM | on | No overflow, 44 px, no axe violation; menu link present | Pass |

The visual baseline of `/admin/gates` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `mdm`, `partners`, `rate-analysis`, `employees`, `hr-lifecycle-thread`, `attendance-register`, `attendance`, `design-literals` and the i18n tests: 103 of 103 pass;
- E2E on desktop and mobile: `partner-pages`, `hr-pages`, `partners`, `partners-screenshots`, `employees`, `employees-screenshots`, `gates-p0714`, `mdm` (30 passed; the three-size scenarios skip the mobile project by design).

Visual approval: pending.
