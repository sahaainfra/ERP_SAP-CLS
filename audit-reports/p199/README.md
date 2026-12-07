# P199 Roster Planner

The registered route is `/hr/attendance/roster`, permission `att.roster.view` (HRMGR, PD, PM, CM, WSUP, AUD), flag `ff.hr.p0704`. Floorplan Form (planner). Source `RosterPlannerPage.jsx`.

Roles: HR and the project roles ask for changes and make patterns; the supervisor and the auditor read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p199-before-1280.png) | [After](p199-after-1280.png) |
| Tablet 768 × 1024 | [Before](p199-before-768.png) | [After](p199-after-768.png) |
| Phone 360 × 740 | [Before](p199-before-360.png) | [After](p199-after-360.png) |

Baseline at `c78803da` as PM with three people deployed at the site. No overflow, no axe finding at any size. Targets under 44 px: 5 at 1280, 5 at 768, 3 at 360. Findings: the pattern buttons 28 px and the links under the planner 15 px; crew and days not kept and the site and first day read once; a change sent with an empty reason only to be refused by the server; changes could be started twice; a pattern with unchosen days sent.

## Hooks and services traced

- `GET /hr/att/roster-board`, `GET /hr/att/roster-changes`, `GET /hr/att/rosters`; `POST /hr/att/roster-changes`, `POST /hr/att/roster-changes/:id/cancel`, `POST /hr/att/rosters`.

## Changes (no server change, no role or business effect)

- Site, crew, first day and days in the address (exported `rosterFiltersOf`), kept on reload and Back.
- A reason under 5 characters said before a change is sent; changes, swaps and Undo cannot be started twice; exported `checkPattern` (name, every day, a start after today); "n people · n days · read on …" (`rp-asof`); texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-39)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| No site | PM | on | "The planner shows the people deployed at a site" | Pass |
| Rows = server | PM | on | Rows and days = `GET /hr/att/roster-board` | Pass |
| Days, crew in address | PM | on | `days=14` kept on reload; `crewId=` rows = server | Pass |
| No reason | PM | on | "Give the reason for the changes first"; no change made | Pass |
| Change and Undo | PM | on | Sent once (changes + 1), Undo clears it | Pass |
| Pattern checked | PM | on | Unchosen days and missing name said; then made | Pass |
| Back | PM | on | `days=14` kept on Back from Deployments | Pass |
| Restricted role | SE | on | No access, names `att.roster.view` | Pass |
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
