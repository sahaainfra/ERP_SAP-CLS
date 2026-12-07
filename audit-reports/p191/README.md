# P191 New Deployment

The registered route is `/hr/deployments/new`, permission `hr.deployment.create` (HRMGR, PD, PM, CM), flag `ff.hr.p0703`. Floorplan Form. Source `NewDeploymentPage.jsx`.

Roles: HR and the project managers deploy; the site roles read deployments but may not make them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p191-before-1280.png) | [After](p191-after-1280.png) |
| Tablet 768 × 1024 | [Before](p191-before-768.png) | [After](p191-after-768.png) |
| Phone 360 × 740 | [Before](p191-before-360.png) | [After](p191-after-360.png) |

Baseline at `c78803da` as HRMGR, empty form. No overflow, no axe finding at any size. Targets under 44 px: 1 at 1280, 1 at 768, 1 at 360. Findings: the back link 18 px; server errors as one line of field names (`personId: …`); no client check; Single/Bulk tab lost on reload; Cancel left without asking.

## Hooks and services traced

- `GET /hr/deployments/plan-check` (300 ms), `POST /hr/deployments`, `PATCH /hr/deployments/:id`, `POST /hr/deployments/:id/submit`.

## Changes (no server change, no role or business effect)

- Exported `checkDeployment(v)`: employee, project, start date, end not before start; a summary at the top (`nd-summary`) with links to the fields and the server's refusals.
- The One person / Bulk tab in the address (`mode=bulk`); Cancel asks when something was typed; the buttons say they are working and cannot be pressed twice; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-31)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Deployments | HRMGR | on | New deployment → `/hr/deployments/new` | Pass |
| Nothing chosen | HRMGR | on | Employee and project listed; no deployment made; link focuses the employee | Pass |
| End before start | HRMGR | on | Said | Pass |
| Bulk tab | HRMGR | on | `mode=bulk` kept on reload, removed for One person | Pass |
| Cancel asks | HRMGR | on | One confirm | Pass |
| Sent once | HRMGR | on | Secondary posting sent; list total + 1 | Pass |
| Restricted role | SE | on | No access, names `hr.deployment.create` | Pass |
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
