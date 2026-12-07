# P192 Crews & Gangs

The registered route is `/hr/crews`, permission `hr.crew.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PLAN), flag `ff.hr.p0703`. Floorplan List report. Source `CrewsPage.jsx`.

Roles: HR and the project roles make crews (`hr.crew.edit`); site roles read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p192-before-1280.png) | [After](p192-after-1280.png) |
| Tablet 768 × 1024 | [Before](p192-before-768.png) | [After](p192-after-768.png) |
| Phone 360 × 740 | [Before](p192-before-360.png) | [After](p192-after-360.png) |

Baseline at `c78803da` as HRMGR with the seeded records. No overflow, no axe finding at any size. Targets under 44 px: 33 at 1280, 33 at 768, 18 at 360. Findings: 33 targets under 44 px at 1280 (18 at 360: column-move buttons 37 px, row links, the links under the list 15 px); search, sort and page lost on reload and Back; empty texts and New in English only.

## Hooks and services traced

- `ListReport` → `GET /hr/crews` (the list is not exportable: no Export).

## Changes (no server change, no role or business effect)

- The list's search, sort, page, size and filters in the address (`address` mode), kept on reload and on Back from a record. The New crew form is in the address too (`new=1`); exported `checkCrew` says a missing site, a code that is not allowed and a short name in a summary (`cw-summary`) before anything is sent; Make the crew cannot be pressed twice.
- Empty texts and New in en, hi and te; 44 px targets (row links, column-move buttons, the links under the list).

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-32)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Count and rows = `GET /hr/crews` total | Pass |
| Not exportable | HRMGR | on | No Export button | Pass |
| Search, reload, Back | HRMGR | on | `q=FIT-1` kept on reload and Back from the record | Pass |
| No match | HRMGR | on | No rows, said | Pass |
| Reader | SE | on | Own count = server, no New | Pass |
| Restricted role | EMP | on | No access, names `hr.crew.view` | Pass |
| Empty company | HRMGR (new company) | on | "No crew here" | Pass |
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
