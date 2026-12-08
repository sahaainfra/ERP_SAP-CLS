# P482 Monthly Material Reconciliation

The registered route is `/inv/reconciliations`, permission `inv.reconciliation.view`, menu: yes (Stores), flag `ff.inv.p1610`. Floorplan Worklist and Object page. Source `src/client/modules/inv/ReconciliationsPage.jsx`.

Roles: The QS makes, explains and sends a site's reconciliation; the project manager and director approve it; BD may not open the page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p482-before-1280.png) | [After](p482-after-1280.png) |
| Tablet 768 × 1024 | [Before](p482-before-768.png) | [After](p482-after-768.png) |
| Phone 360 × 740 | [Before](p482-before-360.png) | [After](p482-after-360.png) |

Baseline at `e263005e` as QS (synthetic `controlsSeed` data: projects K and L with a site and a store each; cement, a rotary hammer, an auto level, an excavator and a tipper class; an approved material request of 800 bags and a receipt of 500 waiting for inspection; a BOQ norm of 8 bags a unit with 5 % wastage and 30 units done this month; 1,000 bags received and 300 issued; cement a key material and the month's reconciliation for site K in draft (48 bags beyond the allowance); hammer RH-100 (₹9,500) with Ravi Kumar, signed for; the auto level's calibration 4 days overdue; excavator EX1 approved by the plant and accounts managers, tipper TP1 in draft; a requisition for 2 excavators sent by the site engineer and one for a tipper in draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab and month were not in the address and the list lost its place on Back; making a reconciliation and sending one were not asked; explanations were refused by the server one at a time; withdraw, cancel and amend used a browser prompt; “1 site(s)” wording; no read time; lines had no row header and the book closing was not checked.

## Hooks and services traced

- `GET /inv/reconciliations/status?period=`, `POST /inv/reconciliations` (make), `GET /inv/reconciliations/{id}` and its history.
- `PATCH /inv/reconciliations/{id}` (explanations, with the row version), `POST /inv/reconciliations/{id}/{submit|withdraw|cancel|amend|recompute}`.
- `GET /inv/reconciliations/lines/{id}/drilldown`, contributions, key materials, the list service `inv.reconciliations`, the decision through `Decide`.

## Changes (no role or business effect)

- The tab and the month in the address; the list keeps search, sort and page on Back; “Read on … at …”; the KPIs counted against the rows and “n of N sites” said.
- Making a site's reconciliation, removing a key material and sending for approval are asked first.
- Explanations checked first (`checkReconLines`: a line beyond the allowance needs its reason and explanation; a subcontractor's wastage who pays and how much; rupees), linked to the field; a change by someone else (409) said with the text kept.
- Withdraw, cancel and amend ask the reason on the page; a return or rejection needs a comment; the item is the row header, the book closing checked against opening + in − out; the drill-down closes with a labelled button and totals its ledger.

## Acceptance checks (`e2e/w08-controls-plant.spec.js`, FR-322)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Status | QS | on | Site L missing, “of 2” sites; read time | Pass |
| Make, answered no | QS | on | Nothing made | Pass |
| Key material 140 % | QS | on | Said, no request | Pass |
| List | QS | on | Search kept on Back | Pass |
| Send with no explanation | QS | on | Reason and explanation said, no request; the link moves to the field | Pass |
| Subcontractor wastage | QS | on | Party and amount said, no request | Pass |
| Changed by someone else | QS | on | 409 said; the explanation kept | Pass |
| Connection lost | QS | on | Said; the explanation kept | Pass |
| Send, answered yes | QS | on | SUBMITTED; unexplained 0 | Pass |
| Return without a comment | PM | on | Said; approved | Pass |
| Restricted role | BD | on | No access, names `inv.reconciliation.view` | Pass |
| Three sizes | QS | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants M-INV and M-PLANT (all through the server's own routes, rules unchanged): quantities and values stay the server's and the page checks its rows against the server's totals; a reconciliation, a machine and a requisition are approved before they take effect; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 850 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `controlsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-controls-plant-checks.test.js` (calibration window, months, key material, reconciliation lines, notes, dashboard period, reasons and decisions, machine, sending a machine, change of status, certificate, requisition, hire): 13 passed; the full unit suite: 2,243 tests: 2,224 passed, 2 failed in the page audit (the disabled Save of P482 had no handler), fixed in `b9cd37a3` with the audit re-run (4 passed), 17 skipped by design;
- E2E `w08-controls-plant` (FR-321 to FR-330): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-capacity`, `plant-equip`, `plant-fleet`, `plant-fuel`, `plant-hire`, `plant-log`, `plant-maint`, `inv-mrc`, `inv-mmd`, `inv-asset`, `ui-v3`: 12 passed (`inv-mrc` and `w08-controls-plant` re-run after `b9cd37a3`: 11 passed); `a0-visual` for the ten routes: 3 passed, 3 skipped by design; visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `eb9a9805` (pages), `19ae09c1`, `b9cd37a3` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P483.
