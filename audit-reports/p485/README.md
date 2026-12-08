# P485 Material Lifecycle Funnel

The registered route is `/inv/material-funnel`, permission `inv.dashboard.view`, menu: yes (Stores), flag `ff.inv.p1611`. Floorplan Analytical list. Source `src/client/modules/inv/MaterialFunnelPage.jsx`.

Roles: The store manager, project manager and director read it; the storekeeper may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p485-before-1280.png) | [After](p485-after-1280.png) |
| Tablet 768 × 1024 | [Before](p485-before-768.png) | [After](p485-after-768.png) |
| Phone 360 × 740 | [Before](p485-before-360.png) | [After](p485-after-360.png) |

Baseline at `e263005e` as STOREMGR (synthetic `controlsSeed` data: projects K and L with a site and a store each; cement, a rotary hammer, an auto level, an excavator and a tipper class; an approved material request of 800 bags and a receipt of 500 waiting for inspection; a BOQ norm of 8 bags a unit with 5 % wastage and 30 units done this month; 1,000 bags received and 300 issued; cement a key material and the month's reconciliation for site K in draft (48 bags beyond the allowance); hammer RH-100 (₹9,500) with Ravi Kumar, signed for; the auto level's calibration 4 days overdue; excavator EX1 approved by the plant and accounts managers, tipper TP1 in draft; a requisition for 2 excavators sent by the site engineer and one for a tipper in draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no filter or opened figure survived a reload or Back; the stage figures were link-buttons under 44 px; the records had no count or total; the items-reaching bars were not checked against the rows; an export failure was a browser alert; no read time.

## Hooks and services traced

- `GET /inv/materials/funnel?projectId=&from=&to=&categoryId=&q=`, `GET /inv/materials/stage?itemId=&stage=`, `GET /inv/materials/export?kind=funnel`.
- `GET /inv/materials/categories`, projects and stores.

## Changes (no role or business effect)

- The project, period, category, search and the figure opened in the address; the scope and “Read on … at …” said; the period checked first.
- The material is the row header; each stage figure is a 44 px button naming the material and stage; the items-reaching bars checked against the rows.
- The records say how many and close with their quantity total; exports said ready or failed on the page.

## Acceptance checks (`e2e/w08-controls-plant.spec.js`, FR-325)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Project | STOREMGR | on | Scope names it; required 800 | Pass |
| Delivered figure | STOREMGR | on | Kept in the address and on reload; one record | Pass |
| Search with no match | STOREMGR | on | Empty state | Pass |
| Impossible date | STOREMGR | on | Said, no request | Pass |
| Restricted role | SK | on | No access, names `inv.dashboard.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants M-INV and M-PLANT (all through the server's own routes, rules unchanged): quantities and values stay the server's and the page checks its rows against the server's totals; a reconciliation, a machine and a requisition are approved before they take effect; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 850 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `controlsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-controls-plant-checks.test.js` (calibration window, months, key material, reconciliation lines, notes, dashboard period, reasons and decisions, machine, sending a machine, change of status, certificate, requisition, hire): 13 passed; the full unit suite: 2,243 tests: 2,224 passed, 2 failed in the page audit (the disabled Save of P482 had no handler), fixed in `b9cd37a3` with the audit re-run (4 passed), 17 skipped by design;
- E2E `w08-controls-plant` (FR-321 to FR-330): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-capacity`, `plant-equip`, `plant-fleet`, `plant-fuel`, `plant-hire`, `plant-log`, `plant-maint`, `inv-mrc`, `inv-mmd`, `inv-asset`, `ui-v3`: 12 passed (`inv-mrc` and `w08-controls-plant` re-run after `b9cd37a3`: 11 passed); `a0-visual` for the ten routes: 3 passed, 3 skipped by design; visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `eb9a9805` (pages), `19ae09c1`, `b9cd37a3` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P486.
