# P190 Deployment

The registered route is `/hr/deployments/deployment`, permission `hr.deployment.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PLAN), flag `ff.hr.p0703`. Floorplan Form (object page). Source `DeploymentPage.jsx`.

Roles: The maker sends, corrects, withdraws or deletes; approvers end or amend; readers read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p190-before-1280.png) | [After](p190-after-1280.png) |
| Tablet 768 × 1024 | [Before](p190-before-768.png) | [After](p190-after-768.png) |
| Phone 360 × 740 | [Before](p190-before-360.png) | [After](p190-after-360.png) |

Baseline at `c78803da` as HRMGR on a deployment waiting for approval. No overflow, no axe finding at any size. Targets under 44 px: 1 at 1280, 1 at 768, 2 at 360. Findings: the back link 18 px, Print 24 px; the tab lost on reload (read once); no time read; actions could be pressed twice; a short reason only refused by the browser; the server's refusal hidden while the reason panel was open; notes in English.

## Hooks and services traced

- `useQuery([hr, dep, id])` → `GET /hr/deployments/:id`; compare and history tabs.
- `POST /hr/deployments/:id/{submit,withdraw,cancel,amend}`, `DELETE`.

## Changes (no server change, no role or business effect)

- The tab in the address (`tab=`, a tab that does not exist opens Details); the time read (`dp-asof`).
- Actions say they are working and cannot be pressed twice; a reason of at least 5 characters checked on the page; the server's refusal in the panel; notes in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-30)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Deployments | HRMGR | on | Row → `/hr/deployments/deployment?id=`; title = server | Pass |
| Tab in address | HRMGR | on | `tab=approvals` kept on reload; `tab=nothing` → Details | Pass |
| Short reason | HRMGR | on | Said; status unchanged | Pass |
| Withdraw | HRMGR | on | "Withdrawn"; server status changed | Pass |
| Approver reads | PM | on | "In force today" | Pass |
| Restricted role | EMP | on | No access, names `hr.deployment.view` | Pass |
| No id | HRMGR | on | "No deployment chosen" | Pass |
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
