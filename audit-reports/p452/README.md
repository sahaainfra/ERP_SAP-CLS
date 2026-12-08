# P452 Gate Exit Verification

The registered route is `/inv/gate-exit`, permission `inv.pass.verify`, menu: yes (Stores), flag `ff.inv.p1602`. Floorplan Form. Source `src/client/modules/inv/GateExitPage.jsx`.

Roles: The guard and the store manager verify a pass and let a vehicle out; the storekeeper may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p452-before-1280.png) | [After](p452-after-1280.png) |
| Tablet 768 × 1024 | [Before](p452-before-768.png) | [After](p452-after-768.png) |
| Phone 360 × 740 | [Before](p452-before-360.png) | [After](p452-after-360.png) |

Baseline at `898aedfe` as STOREMGR (synthetic `inwardSeed` data: project Tower Z with one site, cement (bag), vendor Ambuja Traders, order PO/…/1 for 1,000 bags at ₹400, a Tower Z store with bin MAIN; gate entries MH12AB1234 (unloading, challan CH-77) and KA01CD5678 (handed over, waiting to leave); a work authorisation for 100 bags; a returnable pass approved by CM; a GRN of 100 received and 90 accepted, held for inspection and approved; a return to vendor of 5 sent; 300 bags in stock at ₹40; an issue of 20 bags approved). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the denied page named `inv.inward.view` instead of `inv.pass.verify`; an empty or short code went to the server; a refused code cleared the field; the result was not announced; leaving a vehicle had no working label and no note.

## Hooks and services traced

- `POST /inv/passes/verify` (code and vehicle).
- `GET /inv/gate/dashboard` (vehicles ready to leave), `POST /inv/inward/{id}/exit`.

## Changes (no role or business effect)

- The code and vehicle checked first (`checkVerify`); a refusal keeps the code typed.
- The result in a status region with the pass number and what it carries; a pass used once is said “already used”.
- Vehicles ready to leave in a list with one 44 px action each, one at a time, and a note naming the vehicle; “Read on … at …”.
- The denied page names `inv.pass.verify`.

## Acceptance checks (`e2e/w08-stores-inward.spec.js`, FR-292)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing typed | STOREMGR | on | Code asked, no request | Pass |
| A short vehicle number | STOREMGR | on | Said, no request | Pass |
| Unknown code | STOREMGR | on | Refused, the code kept | Pass |
| The real code | STOREMGR | on | Pass number and items shown | Pass |
| The same code again | STOREMGR | on | “already used” | Pass |
| Let the vehicle out | STOREMGR | on | Note names KA01CD5678; then none waiting | Pass |
| Restricted role | SK | on | No access, names `inv.pass.verify` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantities stay the server's (received = accepted + rejected, issued = posted); a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `inwardSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-inward-checks.test.js` (the inward, weighment, verify, pass, receipt, inspection, return, issue, acknowledgement and amendment checks): 9 passed; the full unit suite: 1,362 tests in the first run's files (1,175 passed, 0 failed; the run stopped at its time limit), the remaining files run separately (result added when it finishes);
- E2E `w08-stores-inward` (FR-291 to FR-300): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate` (the accept button is now `ge-approve`), `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`: 48 passed, 20 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast).

Commit: `85d61ac3` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P453.
