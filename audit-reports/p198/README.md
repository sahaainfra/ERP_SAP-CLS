# P198 Shift Editor

The registered route is `/hr/attendance/shifts/shift`, permission `att.shift.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY), flag `ff.hr.p0704`. Floorplan Form. Source `ShiftEditorPage.jsx`.

Roles: HR makes and changes shifts; readers see them disabled; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p198-before-1280.png) | [After](p198-after-1280.png) |
| Tablet 768 × 1024 | [Before](p198-before-768.png) | [After](p198-after-768.png) |
| Phone 360 × 740 | [Before](p198-before-360.png) | [After](p198-after-360.png) |

Baseline at `c78803da` as HRMGR on the day shift. No overflow, no axe finding at any size. Targets under 44 px: 1 at 1280, 1 at 768, 1 at 360. Findings: the back link 18 px; the server's rules only after saving, as one line of field names; Close left without asking; no time read.

## Hooks and services traced

- `GET /hr/att/shifts/:id`, `POST /hr/att/shifts`, `PATCH /hr/att/shifts/:id`.

## Changes (no server change, no role or business effect)

- Exported `checkShift(v, isNew)` with the server's rules (code, name, a shift of at least an hour, a full day within the paid time, overtime from a full day); a summary (`se-errors`) with links and the server's refusals.
- Close asks when something was changed; Save says it is working and cannot be pressed twice; the time read (`se-asof`); texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-38)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Shifts | HRMGR | on | Row → editor; hours summary = the rule | Pass |
| Rules said first | HRMGR | on | Short name and early overtime listed; row version unchanged; link focuses overtime | Pass |
| Close asks | HRMGR | on | One confirm | Pass |
| Saved | HRMGR | on | "Saved"; name on the server | Pass |
| New shift | HRMGR | on | Bad code and a 30-minute shift said | Pass |
| Reader | SE | on | Fields disabled, no Save | Pass |
| Restricted role | EMP | on | No access, names `att.shift.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes and the server; this page changes none of their rules (it calls the same endpoints with the same bodies). Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P186–P200):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `attendance-register`, `attendance`, `deploy`, `deployments`, `design-literals`, `employees`, `gates`, `gates-p0714`, `gates-pack68`, `hr-lifecycle-thread`, `recruitment` and the i18n tests: 80 of 80 pass (a full-suite run was stopped at 1 221 passed, 0 failed, of 1 381 because of its length);
- E2E `hr-deploy-pages` (FR-26 to FR-40): 15 passed on desktop, 15 skipped on mobile by design;
- E2E regression on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `deployments`, `attendance`, `recruitment`, `employees` (27 passed, 13 skipped by design);
- the visual baselines of the 15 routes were regenerated (90 images: 6 of the 9 per route changed) and the re-run passes.
- Seed note: `e2e/hr-seed.js` `hrDeploy` marks the company's site active (the board and the roster list active sites only).

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
