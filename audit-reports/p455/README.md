# P455 Gate Pass Request

The registered route is `/inv/gate-pass`, permission `inv.pass.view`, menu: yes (Stores), flag `ff.inv.p1602`. Floorplan Form. Source `src/client/modules/inv/GatePassPage.jsx`.

Roles: The storekeeper requests a pass; CM approves; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p455-before-1280.png) | [After](p455-after-1280.png) |
| Tablet 768 × 1024 | [Before](p455-before-768.png) | [After](p455-after-768.png) |
| Phone 360 × 740 | [Before](p455-before-360.png) | [After](p455-after-360.png) |

Baseline at `898aedfe` as SK (synthetic `inwardSeed` data: project Tower Z with one site, cement (bag), vendor Ambuja Traders, order PO/…/1 for 1,000 bags at ₹400, a Tower Z store with bin MAIN; gate entries MH12AB1234 (unloading, challan CH-77) and KA01CD5678 (handed over, waiting to leave); a work authorisation for 100 bags; a returnable pass approved by CM; a GRN of 100 received and 90 accepted, held for inspection and approved; a return to vendor of 5 sent; 300 bags in stock at ₹40; an issue of 20 bags approved). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a past return date and a vendor return without the vendor went to the server; item lines were not linked to their errors; discard happened at once; withdraw asked its reason in a browser prompt; the lines had no total.

## Hooks and services traced

- `GET /inv/gate/vendors`, `POST /inv/passes`, `PATCH /inv/passes/{id}`, `DELETE /inv/passes/{id}`.
- `POST /inv/passes/{id}/{submit|withdraw|amend|cancel|return|print}`, `GET /inv/passes/{id}` and its history.

## Changes (no role or business effect)

- The request checked first (`checkPass`): site, return date not past, destination, purpose, vendor for a vendor return, every line named with a quantity above 0; said in one summary linked to the field.
- The values kept when the connection drops; discarding a draft asked first; withdraw, amend and cancel ask their reason on the page.
- The lines add up in a table foot when they share a unit; “Read on … at …”.

## Acceptance checks (`e2e/w08-stores-inward.spec.js`, FR-295)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing typed | SK | on | Six problems said, no request | Pass |
| Return date past | SK | on | Said, the link moves to the date | Pass |
| Vendor return | SK | on | Vendor asked | Pass |
| Connection lost | SK | on | Said, the second line kept | Pass |
| Saved | SK | on | DRAFT, total 3 | Pass |
| Discard dismissed | SK | on | Kept, no DELETE | Pass |
| Withdraw | SK | on | Short reason said; then withdrawn | Pass |
| Restricted role | BD | on | No access, names `inv.pass` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantities stay the server's (received = accepted + rejected, issued = posted); a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `inwardSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-inward-checks.test.js` (the inward, weighment, verify, pass, receipt, inspection, return, issue, acknowledgement and amendment checks): 9 passed; the full unit suite: 1,362 tests in the first run's files (1,175 passed, 0 failed; the run stopped at its time limit), the remaining files run separately (result added when it finishes);
- E2E `w08-stores-inward` (FR-291 to FR-300): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate` (the accept button is now `ge-approve`), `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`: 48 passed, 20 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast).

Commit: `85d61ac3` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P456.
