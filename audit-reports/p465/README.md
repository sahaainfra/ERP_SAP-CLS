# P465 Receive Transfer

The registered route is `/inv/transfer-receive`, permission `inv.transfer.receive`, menu: yes (Stores), flag `ff.inv.p1605`. Floorplan Form. Source `src/client/modules/inv/TransferReceivePage.jsx`.

Roles: The keeper of the receiving store records what arrived; the store manager resolves the discrepancy; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p465-before-1280.png) | [After](p465-after-1280.png) |
| Tablet 768 × 1024 | [Before](p465-before-768.png) | [After](p465-after-768.png) |
| Phone 360 × 740 | [Before](p465-before-360.png) | [After](p465-after-360.png) |

Baseline at `625d963f` as SK (synthetic `movementSeed` data: project Tower M with one site, cement (bag), a subcontractor with a work authorisation and a BOQ norm; store A (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2) and store C (keepers sk and sk2, 50 bags); an issue of 60 bags to Mason gang A and a free issue of 30 to the subcontractor, both handed over by OTP, 2 certified by QS; a site return of 20 sent; a transfer A→B of 60 approved by CM and dispatched, and a draft of 10; store C counted at 48 against a book of 50 and in review; a running count of store A (not frozen); scrap held (steel off-cuts, 40 kg) and a write-off of torn bags sent for approval). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: nothing entered and more than was dispatched came back from the server; offline the values were lost; a receipt recorded whose photo failed could be recorded again; the short quantity on a final receipt was not shown; the list had no read time.

## Hooks and services traced

- `GET /inv/transfers?filter[status]=IN_TRANSIT` (incoming), `GET /inv/transfers/{id}`, `POST /inv/transfers/{id}/receive`, `POST /inv/transfers/{id}/photos`, the files service for the damage photo.

## Changes (no role or business effect)

- The receipt checked first (`checkReceive`): zero or more, together no more than is on the road, a note up to 300, something or final; linked to the line.
- Offline said first with every value kept; what a final receipt records short shown per line.
- A receipt recorded once: if the photo or the next step fails, the page says so and trying again sends only what is left.
- The incoming list as 44 px rows with a read time; the receipt with its read time.

## Acceptance checks (`e2e/w08-stores-movement.spec.js`, FR-305)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing entered | SK | on | “Enter what was received” said, no request | Pass |
| Above what is on the road | SK | on | Said; the link moves to the line | Pass |
| Final | SK | on | 2 short shown | Pass |
| Offline | SK | on | Said, values kept, no request | Pass |
| Recorded, next step failed | SK | on | Number said; trying again makes no second receipt (one request) | Pass |
| Conservation | SK | on | 60 dispatched = 55 received + 3 damaged + 2 short | Pass |
| Discrepancy resolved | STOREMGR | on | Short reason said on the page; then resolved | Pass |
| Restricted role | BD | on | No access, names `inv.transfer.receive` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and transfer (issued = still out + returned; dispatched = received + damaged + short + on the road); a count is approved before it adjusts (final = book + variance); the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Open point (not changed here, a server rule): the files service has no `inv_transfer` entity, so a damage photo is refused (a 422) like the gate photos of P451. The page says so after the receipt is recorded and never records it twice; registering the entity in `src/server/platform/files/entities.js` is a separate change.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `movementSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-movement-checks.test.js` (return, reconcile, transfer, dispatch, receipt, count plan, counts, reasons, scrap, disposal and invoice checks): 8 passed; the full unit suite: 2223 tests, 2205 passed, 17 skipped, 1 failed (tst-catalogue: nine in ten tests must name their part; the stores check tests did not, 0.8967 — fixed in the next commit by naming their part, 0.9039);
- E2E `w08-stores-movement` (FR-301 to FR-310): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count` (the adjustment is now confirmed), `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer` (discrepancies resolved on the reason panel), `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes: baselines refreshed (light, dark, high contrast), then run again against them: 4 passed.

Commit: `9f0abc19` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P466.
