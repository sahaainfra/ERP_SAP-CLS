# P480 Issue or Return by QR

The registered route is `/inv/asset-scan`, permission `inv.small_asset.acknowledge`, menu: yes (Stores), flag `ff.inv.p1609`. Floorplan Form. Source `src/client/modules/inv/AssetScanPage.jsx`.

Roles: The storekeeper scans and issues; the employee confirms with their code; BD may not open the page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p480-before-1280.png) | [After](p480-after-1280.png) |
| Tablet 768 × 1024 | [Before](p480-before-768.png) | [After](p480-after-768.png) |
| Phone 360 × 740 | [Before](p480-before-360.png) | [After](p480-after-360.png) |

Baseline at `97437776` as SK (synthetic `assetSeed` data: project R; cement, plate and pipe (returnable), a drill, an auto level and a grinder; stores A and B (keepers sk and sk2); a subcontractor, a hire vendor and an employee; a reorder change approved by a second store manager, an issue of 70 bags and a draft change; plate in the catalogue with 200 received, 40 issued to the subcontractor (overdue), 100 hired in to store B at ₹5 a day and a return of 15 good and 5 repairable sent; a hammer and an auto level approved (calibration overdue) and a draft grinder). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the scanned tag was lost on reload; issuing with nobody and a bad code went to the server; a lost connection lost the choice; cancelling a hand-over sent a fixed reason; no read time.

## Hooks and services traced

- The scan service (`ERP:A:{tag}`), `GET /inv/small-assets/{id}`, `GET /inv/small-assets/options`, `GET /inv/small-assets/mine`, `POST /inv/small-assets/{id}/{issue|acknowledge|cancel-handover|return}`.

## Changes (no role or business effect)

- The tag in the address, kept on reload and Back, with “Read on … at …” and a way to scan another.
- The person, the six-digit code and who signed checked first (`checkAssetAction`), linked to the field; kept when the connection drops; each action goes once.
- Cancelling a hand-over asks its reason on the page; the employee checks their code per row before it is sent.

## Acceptance checks (`e2e/w08-stores-assets.spec.js`, FR-320)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tag | SK | on | In the address, kept on reload; read time | Pass |
| Nobody chosen | SK | on | Said, no request; the link moves to the field | Pass |
| Connection lost | SK | on | Said; the person kept | Pass |
| Issued | SK | on | One request; waiting for the code | Pass |
| Bad code | SK | on | Said, no request | Pass |
| Employee code | EMP | on | Their tool waiting; a bad code said | Pass |
| Cancel hand-over | SK | on | Reason asked on the page; cancelled; tag cleared | Pass |
| Restricted role | BD | on | No access, names `inv.small_asset.acknowledge` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and hire (a returnable item's store + work front + with party + repair + in transit = total; a return's good + repairable + lost = its quantity; the report rows add up to the server totals); a reorder change and an asset are approved before they take effect; the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `assetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-assets-checks.test.js` (reorder change, labels, catalogue entry, movement, hire bill, small asset, asset actions and loss checks): 7 passed; the full unit suite: 2,230 tests: 2,213 passed after the breakpoint fix in `ee5053b0` (the one failure was the design-literal check on a px breakpoint, now in rem), 17 skipped by design;
- E2E `w08-stores-assets` (FR-311 to FR-320): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; visual baselines for the ten routes refreshed and checked with `ui-v3` (`a0-visual` and `ui-v3`: 4 passed).

Commit: `69504d8d` (pages), `ee5053b0` (breakpoint fix). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: the W07 parts after P480.
