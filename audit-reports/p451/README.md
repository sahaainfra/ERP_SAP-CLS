# P451 Gate Entry

The registered route is `/inv/gate-entry`, permission `inv.inward.view`, menu: yes (Stores), flag `ff.inv.p1602`. Floorplan Form. Source `src/client/modules/inv/GateEntryPage.jsx`.

Roles: The guard and the storekeeper record a vehicle; the store manager accepts or refuses it; BD may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p451-before-1280.png) | [After](p451-after-1280.png) |
| Tablet 768 × 1024 | [Before](p451-before-768.png) | [After](p451-after-768.png) |
| Phone 360 × 740 | [Before](p451-before-360.png) | [After](p451-after-360.png) |

Baseline at `898aedfe` as SK (synthetic `inwardSeed` data: project Tower Z with one site, cement (bag), vendor Ambuja Traders, order PO/…/1 for 1,000 bags at ₹400, a Tower Z store with bin MAIN; gate entries MH12AB1234 (unloading, challan CH-77) and KA01CD5678 (handed over, waiting to leave); a work authorisation for 100 bags; a returnable pass approved by CM; a GRN of 100 received and 90 accepted, held for inspection and approved; a return to vendor of 5 sent; 300 bags in stock at ₹40; an issue of 20 bags approved). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: every problem came back one at a time from the server (a 422); a photo that did not go after the entry was made left the form open to make a second entry; withdraw, amend and cancel asked their reason in a browser prompt; the weighment was not checked before it was sent; the decision had no comment check.

## Hooks and services traced

- `GET /inv/gate/options`, `GET /inv/appointments`, `GET /inv/gate/vendors?q=`, `GET /inv/gate/purchase-orders?vendorId=`, `GET /inv/gate/check`.
- `POST /inv/inward`, `PATCH /inv/inward/{id}`, `POST /inv/inward/{id}/{submit|photos|weighment|assign|handover|exit|withdraw|amend|cancel|print}`, `GET /inv/inward/{id}` and its history.
- The files service `POST /core/files` for the photos; the workflow decision through `Decide`.

## Changes (no role or business effect)

- Every field checked before sending (`checkInward`), said in one summary linked to the field; the values kept when the connection drops.
- An entry made once: if a photo does not go, the page says the number it was saved as, locks the form and “Try again” sends only what is left.
- Withdraw, amend and cancel ask their reason on the page (5 characters at least); the weighment checked (gross or tare, tare below gross).
- The decision panel (accept, return, reject) asks why before a return or rejection; “Read on … at …” with refresh; print goes through the same one-action-at-a-time guard.

## Acceptance checks (`e2e/w08-stores-inward.spec.js`, FR-291)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing typed | SK | on | No request; site, vehicle, driver and material said; the link moves to the field | Pass |
| A bad phone | SK | on | Said, no request | Pass |
| Connection lost | SK | on | “could not be reached” said, every value kept | Pass |
| Photo refused after saving | SK | on | Number said, form locked, trying again makes no second entry (one row) | Pass |
| Sent | SK | on | Status SUBMITTED, read time shown | Pass |
| Refused without a reason | STOREMGR | on | Reason asked, no request; accepted, status AT_GATE | Pass |
| Weighment | SK | on | Nothing entered and tare = gross said, no request; saved | Pass |
| Cancel | SK | on | Short reason said on the page; then CANCELLED | Pass |
| Restricted role | BD | on | No access, names `inv.inward` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantities stay the server's (received = accepted + rejected, issued = posted); a record is made once; route parameters, data shape and role access are unchanged. India time.

Open point (not changed here, a server rule): the files service refuses photos for `inv_gate_inward` (“Files cannot be attached to \"inv_gate_inward\".”, a 422), so a gate photo cannot be kept today. The page now says so with the number it was saved as and never makes a second entry; registering the entity in `src/platform/files/entities.js` is a separate change.

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `inwardSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-inward-checks.test.js` (the inward, weighment, verify, pass, receipt, inspection, return, issue, acknowledgement and amendment checks): 9 passed; the full unit suite: 1,362 tests in the first run's files (1,175 passed, 0 failed; the run stopped at its time limit), the remaining files run separately (result added when it finishes);
- E2E `w08-stores-inward` (FR-291 to FR-300): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate` (the accept button is now `ge-approve`), `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `offline-pack66`, `w08-stores-reports`: 48 passed, 20 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast).

Commit: `85d61ac3` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P452.
