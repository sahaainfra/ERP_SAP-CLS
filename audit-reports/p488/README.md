# P488 New Equipment

The registered route is `/plant/equipment/new`, permission `plant.equipment.create`, menu: yes (Plant), flag `ff.plant.p1701`. Floorplan Form. Source `src/client/modules/plant/EquipmentNewPage.jsx`.

Roles: The plant manager and supervisor register a machine and send it; the accounts manager approves but may not register.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p488-before-1280.png) | [After](p488-after-1280.png) |
| Tablet 768 × 1024 | [Before](p488-before-768.png) | [After](p488-after-768.png) |
| Phone 360 × 740 | [Before](p488-before-360.png) | [After](p488-after-360.png) |

Baseline at `e263005e` as PLANTMGR (synthetic `controlsSeed` data: projects K and L with a site and a store each; cement, a rotary hammer, an auto level, an excavator and a tipper class; an approved material request of 800 bags and a receipt of 500 waiting for inspection; a BOQ norm of 8 bags a unit with 5 % wastage and 30 units done this month; 1,000 bags received and 300 issued; cement a key material and the month's reconciliation for site K in draft (48 bags beyond the allowance); hammer RH-100 (₹9,500) with Ravi Kumar, signed for; the auto level's calibration 4 days overdue; excavator EX1 approved by the plant and accounts managers, tipper TP1 in draft; a requisition for 2 excavators sent by the site engineer and one for a tipper in draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: saving was greyed out until a class was chosen, then the server refused the rest one at a time; sending was not asked; a draft made before a failed send was made again on retry; leaving with changes was asked only when editing; units were missing from the value and tank labels.

## Hooks and services traced

- `GET /plant/equipment/options`, `GET /plant/equipment/{id}` (editing).
- `POST /plant/equipment`, `PATCH /plant/equipment/{id}` (with the row version), `POST /plant/equipment/{id}/submit`.

## Changes (no role or business effect)

- Saving never greyed out: `checkEquipment` (class, the owner of a hired machine, year 1950 to next year, rupees with 2 decimals, litres and norm with 3, a site only with its project, the lengths; on sending also a road vehicle's registration, a lifting machine's capacity and a fuel norm) said in one summary linked to each field, every value kept.
- Sending asked first; a draft made before a failed send is said and kept, and trying again only sends it; a change by someone else (409) said with every value kept.
- Leaving with changes asked; units in the labels (₹, litres, l/h or km/l); sections labelled.

## Acceptance checks (`e2e/w08-controls-plant.spec.js`, FR-328)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Untouched | PLANTMGR | on | Save enabled; class said, no request | Pass |
| Bad year, value, tank; hired with no owner | PLANTMGR | on | Said, no request; the link moves to the field; values kept | Pass |
| No fuel norm on sending | PLANTMGR | on | Said, no request | Pass |
| Send, answered no | PLANTMGR | on | Nothing sent | Pass |
| Made, sending failed | PLANTMGR | on | Said; values kept; sending again makes one machine (one row) | Pass |
| Changed by someone else | PLANTMGR | on | 409 said; capacity kept | Pass |
| Leave with changes, answered no | PLANTMGR | on | Stays | Pass |
| Restricted role | ACCMGR | on | No access to create; no row made | Pass |
| Three sizes | PLANTMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants M-INV and M-PLANT (all through the server's own routes, rules unchanged): quantities and values stay the server's and the page checks its rows against the server's totals; a reconciliation, a machine and a requisition are approved before they take effect; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 850 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `controlsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-controls-plant-checks.test.js` (calibration window, months, key material, reconciliation lines, notes, dashboard period, reasons and decisions, machine, sending a machine, change of status, certificate, requisition, hire): 13 passed; the full unit suite: 2,243 tests: 2,224 passed, 2 failed in the page audit (the disabled Save of P482 had no handler), fixed in `b9cd37a3` with the audit re-run (4 passed), 17 skipped by design;
- E2E `w08-controls-plant` (FR-321 to FR-330): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-capacity`, `plant-equip`, `plant-fleet`, `plant-fuel`, `plant-hire`, `plant-log`, `plant-maint`, `inv-mrc`, `inv-mmd`, `inv-asset`, `ui-v3`: 12 passed (`inv-mrc` and `w08-controls-plant` re-run after `b9cd37a3`: 11 passed); `a0-visual` for the ten routes: 3 passed, 3 skipped by design; visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `eb9a9805` (pages), `19ae09c1`, `b9cd37a3` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P489.
