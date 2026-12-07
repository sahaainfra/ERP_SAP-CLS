# P187 Onboarding Checklist

The registered route is `/hr/onboarding`, permission `hr.onboarding.view` (SYSADM, ITADM, HRMGR, PAY, HSEO, STOREMGR), flag `ff.hr.p0702`. Floorplan List report. Source `OnboardingPage.jsx`.

Roles: HR sees and completes every task; each department (IT, payroll, HSE, stores) its own; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p187-before-1280.png) | [After](p187-after-1280.png) |
| Tablet 768 × 1024 | [Before](p187-before-768.png) | [After](p187-after-768.png) |
| Phone 360 × 740 | [Before](p187-before-360.png) | [After](p187-after-360.png) |

Baseline at `c78803da` as HRMGR with one joiner (six open tasks). No overflow, no axe finding at any size. Targets under 44 px: 20 at 1280, 20 at 768, 7 at 360. Findings: 20 targets under 44 px (row links 18 px, the link under the table); complete and waive used browser prompts (a short waiver reason was dropped silently); the status filter lost on reload and Back; no time read.

## Hooks and services traced

- `useQuery([hr, onboarding, status])` → `GET /hr/onboarding?status=`.
- `POST /hr/onboarding/:id/complete`, `POST /hr/employees/:id/user`.

## Changes (no server change, no role or business effect)

- The status in the address (`status=`, Open by default, `ALL` for all), kept on reload and on Back from a joiner; exported `onboardingStatusOf`.
- Complete and waive open a panel on the page (`on-act-form`): an optional note, or a waiver reason of at least 5 characters said before anything is sent; the server's refusal shown in the panel; actions cannot be pressed twice.
- "n tasks shown · read on … at …" (`on-asof`); the empty text says when nothing is open; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-27)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts = server | HRMGR | on | Rows and "n open" = `GET /hr/onboarding?status=OPEN` | Pass |
| Short waiver reason | HRMGR | on | Said on the page; open count unchanged on the server | Pass |
| Waive, complete | HRMGR | on | Notes said; rows and counts = server after each | Pass |
| Status in address | HRMGR | on | `status=ALL` kept on reload and Back from the employee | Pass |
| Department | ITADM | on | Its own tasks = server | Pass |
| Restricted role | SE | on | No access, names `hr.onboarding.view` | Pass |
| Nothing open | HRMGR (new company) | on | "No task is open" text | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe; menu link | Pass |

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
