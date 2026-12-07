# P193 Crew

The registered route is `/hr/crews/crew`, permission `hr.crew.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PLAN), flag `ff.hr.p0703`. Floorplan Form (object page). Source `CrewPage.jsx`.

Roles: The crew supervisor and those who keep crews add and end members; others with the view read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p193-before-1280.png) | [After](p193-after-1280.png) |
| Tablet 768 × 1024 | [Before](p193-before-768.png) | [After](p193-after-768.png) |
| Phone 360 × 740 | [Before](p193-before-360.png) | [After](p193-after-360.png) |

Baseline at `c78803da` as HRMGR on a crew with a supervisor and one member. No overflow, no axe finding at any size. Targets under 44 px: 3 at 1280, 3 at 768, 2 at 360. Findings: the back link and member links 18 px; the tab lost on reload; add with no employee sent to the server; End today ended a member at once, with no question, could be pressed twice and stayed on a member already ending today.

## Hooks and services traced

- `GET /hr/crews/:id`; `POST /hr/crews/:id/members`, `POST /hr/crews/:id/members/:mid/end`.

## Changes (no server change, no role or business effect)

- The tab in the address; the time read (`cr-asof`).
- An employee not chosen is said before sending; add and end say they are working and cannot be pressed twice; ending asks first; End today is not offered for a member whose last day is already today; notes in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-33)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Crews | HRMGR | on | Row → crew; count = server's current members | Pass |
| Nobody chosen | HRMGR | on | Said; members unchanged | Pass |
| Added once | HRMGR | on | "Added to the crew"; count + 1 = server | Pass |
| End asks | HRMGR | on | No keeps the member; Yes ends today, count = server | Pass |
| Tab in address | HRMGR | on | `tab=timeline` kept on reload | Pass |
| Reader | SE | on | Members, no add form | Pass |
| Restricted role | EMP | on | No access, names `hr.crew.view` | Pass |
| No id | HRMGR | on | "No crew chosen" | Pass |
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
