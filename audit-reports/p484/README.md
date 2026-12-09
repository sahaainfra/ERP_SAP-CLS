# P484 Materials Management Dashboard

The registered route is `/inv/materials-dashboard`, permission `inv.dashboard.view`, menu: yes (Stores), flag `ff.inv.p1611`. Floorplan Overview. Source `src/client/modules/inv/MaterialsDashboardPage.jsx`.

Roles: The store manager, project manager and director read it; the storekeeper may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p484-before-1280.png) | [After](p484-after-1280.png) |
| Tablet 768 × 1024 | [Before](p484-before-768.png) | [After](p484-after-768.png) |
| Phone 360 × 740 | [Before](p484-before-360.png) | [After](p484-after-360.png) |

Baseline at `e263005e` as STOREMGR (synthetic `controlsSeed` data: projects K and L with a site and a store each; cement, a rotary hammer, an auto level, an excavator and a tipper class; an approved material request of 800 bags and a receipt of 500 waiting for inspection; a BOQ norm of 8 bags a unit with 5 % wastage and 30 units done this month; 1,000 bags received and 300 issued; cement a key material and the month's reconciliation for site K in draft (48 bags beyond the allowance); hammer RH-100 (₹9,500) with Ravi Kumar, signed for; the auto level's calibration 4 days overdue; excavator EX1 approved by the plant and accounts managers, tipper TP1 in draft; a requisition for 2 excavators sent by the site engineer and one for a tipper in draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: filters (except the project) and the open records were lost on reload and Back; the tiles came in a fixed order, so on a phone the ones needing a decision were below the fold; the filters were bare labels with inline styles; an export failure was a browser alert; no read time or scope line; a start date after today with no end failed the whole page.

## Hooks and services traced

- `GET /inv/materials/dashboard?projectId=&storeId=&from=&to=`, `GET /inv/materials/drill?kind=`, `GET /inv/materials/export?kind=`.
- `GET /inv/materials/projects`, `GET /inv/materials/stores`, the task count.

## Changes (no role or business effect)

- The project, store, period and the open records in the address; the scope (view and period) and “Read on … at …” said.
- The tiles that need a decision first (bad, then watch, then the rest), on a phone too, with a line saying how many; the reconciliation tile reads “a of n sites”.
- The period checked first (`checkMmdPeriod`, including a start after today with no end); the filters are labelled fields that stack on a phone.
- The records say “n of N”, total their quantity and value and close with a labelled button; queues say when they show fewer than they count; exports one at a time, “file ready” or why it failed said on the page; the grids use tokens.

## Acceptance checks (`e2e/w08-controls-plant.spec.js`, FR-324)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Order | STOREMGR | on | Decision tiles first | Pass |
| Project | STOREMGR | on | Scope names the project | Pass |
| Records | STOREMGR | on | Kept in the address and on reload; “of 1”; one row | Pass |
| Period out of order | STOREMGR | on | Said, no request | Pass |
| Export fails | STOREMGR | on | Said on the page | Pass |
| Export | STOREMGR | on | “file ready” | Pass |
| Restricted role | SK | on | No access, names `inv.dashboard.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants M-INV and M-PLANT (all through the server's own routes, rules unchanged): quantities and values stay the server's and the page checks its rows against the server's totals; a reconciliation, a machine and a requisition are approved before they take effect; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 850 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `controlsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-controls-plant-checks.test.js` (calibration window, months, key material, reconciliation lines, notes, dashboard period, reasons and decisions, machine, sending a machine, change of status, certificate, requisition, hire): 13 passed; the full unit suite: 2,243 tests: 2,224 passed, 2 failed in the page audit (the disabled Save of P482 had no handler), fixed in `b9cd37a3` with the audit re-run (4 passed), 17 skipped by design;
- E2E `w08-controls-plant` (FR-321 to FR-330): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-capacity`, `plant-equip`, `plant-fleet`, `plant-fuel`, `plant-hire`, `plant-log`, `plant-maint`, `inv-mrc`, `inv-mmd`, `inv-asset`, `ui-v3`: 12 passed (`inv-mrc` and `w08-controls-plant` re-run after `b9cd37a3`: 11 passed); `a0-visual` for the ten routes: 3 passed, 3 skipped by design; visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `eb9a9805` (pages), `19ae09c1`, `b9cd37a3` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P485.
