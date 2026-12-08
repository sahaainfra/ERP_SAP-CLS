# P466 In-Transit Stock Ageing

The registered route is `/inv/in-transit`, permission `inv.transfer.view`, menu: yes (Stores), flag `ff.inv.p1605`. Floorplan Form/report. Source `src/client/modules/inv/InTransitPage.jsx`.

Roles: Every transfer role reads the report; the store manager exports; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p466-before-1280.png) | [After](p466-after-1280.png) |
| Tablet 768 × 1024 | [Before](p466-before-768.png) | [After](p466-after-768.png) |
| Phone 360 × 740 | [Before](p466-before-360.png) | [After](p466-after-360.png) |

Baseline at `625d963f` as STOREMGR (synthetic `movementSeed` data: project Tower M with one site, cement (bag), a subcontractor with a work authorisation and a BOQ norm; store A (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2) and store C (keepers sk and sk2, 50 bags); an issue of 60 bags to Mason gang A and a free issue of 30 to the subcontractor, both handed over by OTP, 2 certified by QS; a site return of 20 sent; a transfer A→B of 60 approved by CM and dispatched, and a draft of 10; store C counted at 48 against a book of 50 and in review; a running count of store A (not frozen); scrap held (steel off-cuts, 40 kg) and a write-off of torn bags sent for approval). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the store was lost on reload; no scope or read time; a late row was marked by colour only; the rows had no total and the bands were not checked against them; the CSV gave no word when ready.

## Hooks and services traced

- `GET /inv/transfers/options`, `GET /inv/in-transit?storeId=`.

## Changes (no role or business effect)

- The store in the address, kept on reload and Back, named in the scope with “Read on … at …”.
- The ageing bands as a list; their lines checked against the rows, a difference said; a table foot adding on the road and held.
- A row past the alert days marked “late” in words; the CSV named by store and said ready.

## Acceptance checks (`e2e/w08-stores-movement.spec.js`, FR-306)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Store chosen | STOREMGR | on | In the address, named, kept on reload | Pass |
| Rows and bands | STOREMGR | on | The dispatched draft listed; no difference warning | Pass |
| Conservation | STOREMGR | on | On the road in the rows = dispatched − received − damaged − short in the transfers | Pass |
| CSV | STOREMGR | on | “file ready” | Pass |
| Restricted role | BD | on | No access, names `inv.transfer.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and transfer (issued = still out + returned; dispatched = received + damaged + short + on the road); a count is approved before it adjusts (final = book + variance); the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `movementSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-movement-checks.test.js` (return, reconcile, transfer, dispatch, receipt, count plan, counts, reasons, scrap, disposal and invoice checks): 8 passed; the full unit suite: 2223 tests, 2205 passed, 17 skipped, 1 failed (tst-catalogue: nine in ten tests must name their part; the stores check tests did not, 0.8967 — fixed in the next commit by naming their part, 0.9039);
- E2E `w08-stores-movement` (FR-301 to FR-310): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count` (the adjustment is now confirmed), `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer` (discrepancies resolved on the reason panel), `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes: baselines refreshed (light, dark, high contrast), then run again against them: 4 passed.

Commit: `9f0abc19` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P467.
