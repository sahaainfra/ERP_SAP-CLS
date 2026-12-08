# P471 Reorder Parameters

The registered route is `/inv/reorder-params`, permission `inv.reorder.view`, menu: yes (Stores), flag `ff.inv.p1607`. Floorplan List. Source `src/client/modules/inv/ReorderParamsPage.jsx`.

Roles: The storekeeper edits and sends a change; another store manager approves it; BD may not open the page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p471-before-1280.png) | [After](p471-after-1280.png) |
| Tablet 768 × 1024 | [Before](p471-before-768.png) | [After](p471-after-768.png) |
| Phone 360 × 740 | [Before](p471-before-360.png) | [After](p471-after-360.png) |

Baseline at `97437776` as STOREMGR (synthetic `assetSeed` data: project R; cement, plate and pipe (returnable), a drill, an auto level and a grinder; stores A and B (keepers sk and sk2); a subcontractor, a hire vendor and an employee; a reorder change approved by a second store manager, an issue of 70 bags and a draft change; plate in the catalogue with 200 received, 40 issued to the subcontractor (overdue), 100 hired in to store B at ₹5 a day and a return of 15 good and 5 repairable sent; a hammer and an auto level approved (calibration overdue) and a draft grinder). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the store was lost on reload and Back; a change with an item twice, a zero level or a bad lead time came back from the server one at a time; a change made but not sent was made again on retry; withdraw and cancel asked in a browser prompt; no read time; the items below their level were not counted.

## Hooks and services traced

- `GET /inv/reorder-params/options`, `GET /inv/reorder-params?storeId=`, `POST /inv/reorder-changes`, `POST /inv/reorder-changes/{id}/{submit|withdraw|cancel}`, `GET /inv/reorder-changes/{id}` and its history, `POST /inv/reorder-changes/recalc`, the CSV import and export.
- The list service with `inv.reorder_changes`; the workflow decision through `Decide`.

## Changes (no role or business effect)

- The store in the address, kept on reload and Back; the items below their reorder level counted; “Read on … at …”.
- A change checked first (`checkReorderChange`: an item once, levels above zero and in order, lead days, at most 500 lines, a reason), said in one summary linked to the cell.
- The values kept when the connection drops; a change made but not sent is said with its number and sending again only sends it.
- Withdraw and cancel ask the reason on the page; the decision asks why before a return or rejection; the list keeps search, sort and page on Back.

## Acceptance checks (`e2e/w08-stores-assets.spec.js`, FR-311)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| No store | STOREMGR | on | Store asked; chosen store in the address, kept on reload | Pass |
| Below level | STOREMGR | on | 1 item counted; read time | Pass |
| CSV | STOREMGR | on | “file ready” | Pass |
| Item twice, zero, lead days | STOREMGR | on | Said, no request; the link moves to the cell | Pass |
| Connection lost | STOREMGR | on | Said; level and reason kept | Pass |
| Made, sending failed | STOREMGR | on | Number said; sending again makes one change (one row) | Pass |
| Refused without a reason | STOREMGR (sm2) | on | Reason asked, no request; decided | Pass |
| Cancel | STOREMGR | on | Reason asked on the page; CANCELLED; search kept on Back | Pass |
| Restricted role | BD | on | No access, names `inv.reorder.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and hire (a returnable item's store + work front + with party + repair + in transit = total; a return's good + repairable + lost = its quantity; the report rows add up to the server totals); a reorder change and an asset are approved before they take effect; the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `assetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-assets-checks.test.js` (reorder change, labels, catalogue entry, movement, hire bill, small asset, asset actions and loss checks): 7 passed; the full unit suite: 2,230 tests: 2,213 passed after the breakpoint fix in `ee5053b0` (the one failure was the design-literal check on a px breakpoint, now in rem), 17 skipped by design;
- E2E `w08-stores-assets` (FR-311 to FR-320): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; visual baselines for the ten routes refreshed and checked with `ui-v3` (`a0-visual` and `ui-v3`: 4 passed).

Commit: `69504d8d` (pages), `ee5053b0` (breakpoint fix). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P472.
