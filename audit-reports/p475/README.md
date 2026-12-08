# P475 Formwork and Scaffolding

The registered route is `/inv/rta`, permission `inv.movement.view`, menu: yes (Stores), flag `ff.inv.p1608`. Floorplan Form. Source `src/client/modules/inv/RtaDashboardPage.jsx`.

Roles: The store manager keeps the catalogue; the storekeeper reads; BD may not open the page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p475-before-1280.png) | [After](p475-after-1280.png) |
| Tablet 768 × 1024 | [Before](p475-before-768.png) | [After](p475-after-768.png) |
| Phone 360 × 740 | [Before](p475-before-360.png) | [After](p475-after-360.png) |

Baseline at `97437776` as STOREMGR (synthetic `assetSeed` data: project R; cement, plate and pipe (returnable), a drill, an auto level and a grinder; stores A and B (keepers sk and sk2); a subcontractor, a hire vendor and an employee; a reorder change approved by a second store manager, an issue of 70 bags and a draft change; plate in the catalogue with 200 received, 40 issued to the subcontractor (overdue), 100 hired in to store B at ₹5 a day and a return of 15 good and 5 repairable sent; a hammer and an auto level approved (calibration overdue) and a draft grinder). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a catalogue entry went to the server unchecked; a lost connection lost the values; the tab was not kept; the positions of an item were not checked to add up; stock in transit was not shown; no read time or total.

## Hooks and services traced

- `GET /inv/rta/dashboard`, `GET /inv/rta/reconciliation`, `GET /inv/rta/catalogue`, `GET /inv/rta/catalogue/candidates`, `POST /inv/rta/catalogue`, `PATCH /inv/rta/catalogue/{id}`.

## Changes (no role or business effect)

- Every item conserved: store + work front + with party + repair + in transit = total, a difference said; a transit column and a total row; “Read on … at …”.
- The tab in the address, 44 px links marked `aria-current`.
- A catalogue entry checked first (`checkRtaAsset`: item, quantity, money, life), linked to the field; values kept when the connection drops; added once.

## Acceptance checks (`e2e/w08-stores-assets.spec.js`, FR-315)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Positions | STOREMGR | on | Plate 300 accounted; 40 overdue; no difference warning | Pass |
| Catalogue tab | STOREMGR | on | In the address, current | Pass |
| Nothing typed | STOREMGR | on | Item, money and quantity asked, no request; the link moves to the item | Pass |
| Connection lost | STOREMGR | on | Said; replacement value kept | Pass |
| Added | STOREMGR | on | One row | Pass |
| Restricted role | BD | on | No access, names `inv.movement.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and hire (a returnable item's store + work front + with party + repair + in transit = total; a return's good + repairable + lost = its quantity; the report rows add up to the server totals); a reorder change and an asset are approved before they take effect; the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `assetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-assets-checks.test.js` (reorder change, labels, catalogue entry, movement, hire bill, small asset, asset actions and loss checks): 7 passed; the full unit suite: 2,230 tests: 2,213 passed after the breakpoint fix in `ee5053b0` (the one failure was the design-literal check on a px breakpoint, now in rem), 17 skipped by design;
- E2E `w08-stores-assets` (FR-311 to FR-320): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; visual baselines for the ten routes refreshed and checked with `ui-v3` (`a0-visual` and `ui-v3`: 4 passed).

Commit: `69504d8d` (pages), `ee5053b0` (breakpoint fix). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P476.
