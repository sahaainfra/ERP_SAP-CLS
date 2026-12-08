# P463 Stock Transfers

The registered route is `/inv/transfers`, permission `inv.transfer.view`, menu: yes (Stores), flag `ff.inv.p1605`. Floorplan List. Source `src/client/modules/inv/TransfersPage.jsx`.

Roles: The storekeeper requests, dispatches and receives; CM approves; the store manager resolves discrepancies; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p463-before-1280.png) | [After](p463-after-1280.png) |
| Tablet 768 × 1024 | [Before](p463-before-768.png) | [After](p463-after-768.png) |
| Phone 360 × 740 | [Before](p463-before-360.png) | [After](p463-after-360.png) |

Baseline at `625d963f` as SK (synthetic `movementSeed` data: project Tower M with one site, cement (bag), a subcontractor with a work authorisation and a BOQ norm; store A (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2) and store C (keepers sk and sk2, 50 bags); an issue of 60 bags to Mason gang A and a free issue of 30 to the subcontractor, both handed over by OTP, 2 certified by QS; a site return of 20 sent; a transfer A→B of 60 approved by CM and dispatched, and a draft of 10; store C counted at 48 against a book of 50 and in review; a running count of store A (not frozen); scrap held (steel off-cuts, 40 kg) and a write-off of torn bags sent for approval). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: all and in transit were two buttons with no current state and not kept in the address; the dispatch was not checked before sending; resolving and refusing a discrepancy asked in a browser prompt; the lines did not show where the dispatched quantity went; no read time.

## Hooks and services traced

- `GET /inv/transfers/summary`, the list service with `inv.transfers` (in transit with `inTransit=Y`).
- `GET /inv/transfers/{id}`, `POST /inv/transfers/{id}/{submit|dispatch|withdraw|cancel|print}`, `POST /inv/transfers/{id}/discrepancies/{did}/resolve`, the workflow decision.

## Changes (no role or business effect)

- All and in transit are two 44 px links marked `aria-current`, kept in the address; the figures with “Read on … at …”; the list search, sort and page kept on Back.
- Each line shows requested, dispatched, received, damaged, short and on the road (dispatched = received + damaged + short + on the road), added up when they share a unit.
- The dispatch checked first (`checkDispatch`: vehicle as the server takes it, driver up to 80, e-way bill up to 20), linked to the field.
- Resolving or refusing a discrepancy, withdraw and cancel ask the reason on the page; the decision asks why before a return or rejection.

## Acceptance checks (`e2e/w08-stores-movement.spec.js`, FR-303)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| In transit | SK | on | In the address, marked current; the dispatched transfer listed, the draft not | Pass |
| Search and Back | SK | on | Search, row and in-transit kept | Pass |
| Lines accounted | SK | on | 60 dispatched, all on the road | Pass |
| Returned without a reason | CM | on | Reason asked, no request; approved | Pass |
| Bad vehicle number | SK | on | Said, no request; the link moves to the field | Pass |
| Dispatched | SK | on | One request; dispatched 10 | Pass |
| Restricted role | BD | on | No access, names `inv.transfer.view` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and transfer (issued = still out + returned; dispatched = received + damaged + short + on the road); a count is approved before it adjusts (final = book + variance); the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `movementSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-movement-checks.test.js` (return, reconcile, transfer, dispatch, receipt, count plan, counts, reasons, scrap, disposal and invoice checks): 8 passed; the full unit suite: 2223 tests, 2205 passed, 17 skipped, 1 failed (tst-catalogue: nine in ten tests must name their part; the stores check tests did not, 0.8967 — fixed in the next commit by naming their part, 0.9039);
- E2E `w08-stores-movement` (FR-301 to FR-310): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count` (the adjustment is now confirmed), `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer` (discrepancies resolved on the reason panel), `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes: baselines refreshed (light, dark, high contrast), then run again against them: 4 passed.

Commit: `9f0abc19` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P464.
