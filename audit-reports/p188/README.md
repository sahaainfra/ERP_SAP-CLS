# P188 Deployment Board

The registered route is `/hr/deployment-board`, permission `hr.deployment.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PLAN), flag `ff.hr.p0703`. Floorplan Form (board). Source `DeploymentBoardPage.jsx`.

Roles: Managers with `hr.deployment.amend` move people between crews (sent for approval); the rest read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p188-before-1280.png) | [After](p188-after-1280.png) |
| Tablet 768 × 1024 | [Before](p188-before-768.png) | [After](p188-after-768.png) |
| Phone 360 × 740 | [Before](p188-before-360.png) | [After](p188-after-360.png) |

Baseline at `c78803da` as PM with three people deployed of four planned and one waiting. No overflow, no axe finding at any size. Targets under 44 px: 6 at 1280, 6 at 768, 6 at 360. Findings: person links 20 px and the links under the board 15 px; day, project and site lost on reload and Back (only read once from the address); no totals or read time; a move could be started again while the first was being sent.

## Hooks and services traced

- `useQuery([hr, board, deploy, date, projectId, siteId])` → `GET /hr/deployment-board`.
- `POST /hr/deployments/:id/move`, `POST /hr/deployments/:id/cancel` (Undo); print `GET /hr/deployment-board/print`, export `GET /hr/deployments/export`.

## Changes (no server change, no role or business effect)

- Day, project and site in the address (exported `boardFiltersOf`), kept on reload and Back; today drops `date=`.
- "n sites · n deployed of n planned · n changes waiting · read on … at …" (`db-asof`); a move and Undo say they are working and cannot be started twice.
- Texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-28)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts = server | PM | on | Site count, persons and totals = `GET /hr/deployment-board` | Pass |
| Move and Undo | PM | on | "sent to Fitters B for approval", Change waiting, Undo clears it | Pass |
| Day in address | PM | on | `date=` kept on reload; the server's count for that day | Pass |
| Back from a person | PM | on | `siteId=` kept, same count | Pass |
| Restricted role | EMP | on | No access, names `hr.deployment.view` | Pass |
| No deployment | HRMGR (new company) | on | "No site to show" | Pass |
| Three sizes, menu | PM | on | No overflow, 44 px, no axe; menu link | Pass |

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
