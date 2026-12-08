# P470 Scrap, Disposal and Expiry

The registered route is `/inv/scrap`, permission `inv.scrap_disposal.view`, menu: yes (Stores), flag `ff.inv.p1606`. Floorplan List. Source `src/client/modules/inv/ScrapPage.jsx`.

Roles: The storekeeper enters scrap; the store manager makes disposals and another store manager approves; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p470-before-1280.png) | [After](p470-after-1280.png) |
| Tablet 768 × 1024 | [Before](p470-before-768.png) | [After](p470-after-768.png) |
| Phone 360 × 740 | [Before](p470-before-360.png) | [After](p470-after-360.png) |

Baseline at `625d963f` as SK (synthetic `movementSeed` data: project Tower M with one site, cement (bag), a subcontractor with a work authorisation and a BOQ norm; store A (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2) and store C (keepers sk and sk2, 50 bags); an issue of 60 bags to Mason gang A and a free issue of 30 to the subcontractor, both handed over by OTP, 2 certified by QS; a site return of 20 sent; a transfer A→B of 60 approved by CM and dispatched, and a draft of 10; store C counted at 48 against a book of 50 and in review; a running count of store A (not frozen); scrap held (steel off-cuts, 40 kg) and a write-off of torn bags sent for approval). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: scrap and a disposal went to the server unchecked (buttons were disabled with no reason); withdraw and cancel asked in a browser prompt; the tabs and the expiry filter were not current or kept; the disposal had no read time or total; the invoice was saved unchecked.

## Hooks and services traced

- The list service with `inv.scrap_entries` and `inv.scrap_disposals`; `POST /inv/scrap-entries`, `GET /inv/gate/vendors` (dealers).
- `POST /inv/scrap-disposals`, `GET|PATCH /inv/scrap-disposals/{id}`, `POST /inv/scrap-disposals/{id}/{submit|withdraw|cancel|print}`, `GET /inv/expiry`, the workflow decision.

## Changes (no role or business effect)

- The tabs as 44 px links marked `aria-current`, kept in the address; both lists keep search, sort and page on Back; the expiry filter in the address.
- Scrap checked first (`checkScrapEntry`) and a disposal (`checkDisposal`: the scrap chosen, for a sale the dealer and an amount above zero), linked to the field; the values kept when the connection drops.
- The disposal with “Read on … at …”, its weight and the scrap added up; the invoice checked; withdraw and cancel ask their reason on the page; the decision asks why first.

## Acceptance checks (`e2e/w08-stores-movement.spec.js`, FR-310)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing typed | SK | on | Store, what and quantity asked, no request | Pass |
| Negative weight | SK | on | Said; the link moves to the field | Pass |
| Connection lost | SK | on | Said, values kept | Pass |
| Entered | SK | on | Note; one row | Pass |
| Disposals tab | STOREMGR | on | In the address, current; search and Back kept | Pass |
| A sale with nothing | STOREMGR | on | Store, scrap, dealer and amount asked, no request | Pass |
| Write-off made | STOREMGR | on | 40 kg, read time | Pass |
| Cancel | STOREMGR | on | Short reason said; then CANCELLED; the scrap held again | Pass |
| Refused without a reason | STOREMGR (sm2) | on | Reason asked, no request; approved | Pass |
| Expiry filter | STOREMGR | on | In the address, kept on reload | Pass |
| Restricted role | BD | on | No access, names `inv.scrap_disposal.view` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and transfer (issued = still out + returned; dispatched = received + damaged + short + on the road); a count is approved before it adjusts (final = book + variance); the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `movementSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-movement-checks.test.js` (return, reconcile, transfer, dispatch, receipt, count plan, counts, reasons, scrap, disposal and invoice checks): 8 passed; the full unit suite: 2223 tests, 2205 passed, 17 skipped, 1 failed (tst-catalogue: nine in ten tests must name their part; the stores check tests did not, 0.8967 — fixed in the next commit by naming their part, 0.9039);
- E2E `w08-stores-movement` (FR-301 to FR-310): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count` (the adjustment is now confirmed), `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer` (discrepancies resolved on the reason panel), `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes: baselines refreshed (light, dark, high contrast), then run again against them: 4 passed.

Commit: `9f0abc19` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: the files service to accept `inv_transfer` and `inv_gate_inward` photos (see P465 and P451), then the W07 parts after P470.
