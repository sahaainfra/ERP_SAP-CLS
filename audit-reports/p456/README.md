# P456 Create GRN

The registered route is `/inv/grn-new`, permission `inv.grn.create`, menu: yes (Stores), flag `ff.inv.p1603`. Floorplan Form. Source `src/client/modules/inv/GrnNewPage.jsx`.

Roles: The storekeeper and store manager make a receipt; accounts may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p456-before-1280.png) | [After](p456-after-1280.png) |
| Tablet 768 × 1024 | [Before](p456-before-768.png) | [After](p456-after-768.png) |
| Phone 360 × 740 | [Before](p456-before-360.png) | [After](p456-after-360.png) |

Baseline at `898aedfe` as SK (synthetic `inwardSeed` data: project Tower Z with one site, cement (bag), vendor Ambuja Traders, order PO/…/1 for 1,000 bags at ₹400, a Tower Z store with bin MAIN; gate entries MH12AB1234 (unloading, challan CH-77) and KA01CD5678 (handed over, waiting to leave); a work authorisation for 100 bags; a returnable pass approved by CM; a GRN of 100 received and 90 accepted, held for inspection and approved; a return to vendor of 5 sent; 300 bags in stock at ₹40; an issue of 20 bags approved). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: nothing counted, accepted above received and a future manufacturing date came back from the server one at a time; a photo failure after saving could make a second receipt; an order search with no match said nothing; the count of lines done was not shown.

## Hooks and services traced

- `GET /inv/grns/ready`, `GET /inv/gate/purchase-orders?q=`, `GET /inv/grns/prefill`.
- `POST /inv/grns`, `POST /inv/grns/{id}/submit`, the files service for photos; offline, the receipt queued for later.

## Changes (no role or business effect)

- The receipt checked first (`checkGrn`): something received, accepted not above received, dates not in the future; said in one summary linked to the line.
- The lines counted (“n of m counted”) and rejected worked out; the values kept when the connection drops; a receipt made once.
- An order search with no match said; offline queueing kept.

## Acceptance checks (`e2e/w08-stores-inward.spec.js`, FR-296)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Order not found | SK | on | Said | Pass |
| Nothing counted | SK | on | Said, no request | Pass |
| Accepted above received, future date | SK | on | Both said, the link moves to the line | Pass |
| Counted | SK | on | Rejected 2, “1 of 1 counted” | Pass |
| Connection lost | SK | on | Said, the counts kept | Pass |
| Sent | SK | on | SUBMITTED, one receipt for the entry | Pass |
| Restricted role | ACCMGR | on | No access, names `inv.grn.create` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantities stay the server's (received = accepted + rejected, issued = posted); a record is made once; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `inwardSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-inward-checks.test.js` (the inward, weighment, verify, pass, receipt, inspection, return, issue, acknowledgement and amendment checks): 9 passed; the full unit suite: 1,362 tests in the first run's files (1,175 passed, 0 failed; the run stopped at its time limit), the remaining files run separately (result added when it finishes);
- E2E `w08-stores-inward` (FR-291 to FR-300): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate` (the accept button is now `ge-approve`), `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`: 48 passed, 20 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast).

Commit: `85d61ac3` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P457.
