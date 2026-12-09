# P489 Equipment Requisitions

The registered route is `/plant/requisitions`, permission `plant.requisition.view`, menu: yes (Plant), flag `ff.plant.p1702`. Floorplan List, worklist and Object page. Source `src/client/modules/plant/RequisitionsPage.jsx`.

Roles: The site engineer raises a requisition; the construction manager approves it; the plant manager meets it from the fleet or by hire; the storekeeper may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p489-before-1280.png) | [After](p489-after-1280.png) |
| Tablet 768 × 1024 | [Before](p489-before-768.png) | [After](p489-after-768.png) |
| Phone 360 × 740 | [Before](p489-before-360.png) | [After](p489-after-360.png) |

Baseline at `e263005e` as PLANTMGR (synthetic `controlsSeed` data: projects K and L with a site and a store each; cement, a rotary hammer, an auto level, an excavator and a tipper class; an approved material request of 800 bags and a receipt of 500 waiting for inspection; a BOQ norm of 8 bags a unit with 5 % wastage and 30 units done this month; 1,000 bags received and 300 issued; cement a key material and the month's reconciliation for site K in draft (48 bags beyond the allowance); hammer RH-100 (₹9,500) with Ravi Kumar, signed for; the auto level's calibration 4 days overdue; excavator EX1 approved by the plant and accounts managers, tipper TP1 in draft; a requisition for 2 excavators sent by the site engineer and one for a tipper in draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list or desk view and the list's place were lost on Back; the record tab was read once from the address and not written back; sending and hiring were not asked; withdraw, cancel and amend used a browser prompt; the hire quantity went unchecked; times were raw strings; the desk had no read time or total.

## Hooks and services traced

- The list service `plant.requisitions`; `GET /plant/requisitions/{id}` and its history; `GET /plant/allocations/availability`.
- `POST /plant/requisitions/{id}/{submit|withdraw|cancel|amend|hire}`; the decision through `Decide`; the CSV export.

## Changes (no role or business effect)

- The view (list or desk) and the list's search, sort and page kept on Back; the record tab in the address; “Read on … at …”; times in IST; the desk totals what is still open.
- Sending and hiring asked first; the hire checked (`checkHire`: a whole number up to what is still open, and why) and linked to its field.
- Withdraw, cancel and amend ask the reason on the page; a return or rejection needs a comment; a second decision on a stale page is refused and said.

## Acceptance checks (`e2e/w08-controls-plant.spec.js`, FR-329)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| List | PLANTMGR | on | Search kept on Back | Pass |
| Desk | PLANTMGR | on | Kept in the address and on reload; read time | Pass |
| Reject without a comment | CM | on | Said; approved | Pass |
| Second decision | CM | on | Refused and said | Pass |
| Hire 9 of 2, reason “ab” | PLANTMGR | on | Said, no request; answered no, nothing sent | Pass |
| Send draft, answered no | SE | on | Still DRAFT; cancel opens the reason panel | Pass |
| Restricted role | SK | on | No access, names `plant.requisition.view` | Pass |
| Three sizes | PLANTMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants M-INV and M-PLANT (all through the server's own routes, rules unchanged): quantities and values stay the server's and the page checks its rows against the server's totals; a reconciliation, a machine and a requisition are approved before they take effect; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 850 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `controlsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-controls-plant-checks.test.js` (calibration window, months, key material, reconciliation lines, notes, dashboard period, reasons and decisions, machine, sending a machine, change of status, certificate, requisition, hire): 13 passed; the full unit suite: 2,243 tests: 2,224 passed, 2 failed in the page audit (the disabled Save of P482 had no handler), fixed in `b9cd37a3` with the audit re-run (4 passed), 17 skipped by design;
- E2E `w08-controls-plant` (FR-321 to FR-330): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-capacity`, `plant-equip`, `plant-fleet`, `plant-fuel`, `plant-hire`, `plant-log`, `plant-maint`, `inv-mrc`, `inv-mmd`, `inv-asset`, `ui-v3`: 12 passed (`inv-mrc` and `w08-controls-plant` re-run after `b9cd37a3`: 11 passed); `a0-visual` for the ten routes: 3 passed, 3 skipped by design; visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `eb9a9805` (pages), `19ae09c1`, `b9cd37a3` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P490.
