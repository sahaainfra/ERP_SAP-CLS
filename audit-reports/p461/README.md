# P461 Site Returns

The registered route is `/inv/site-returns`, permission `inv.site_return.view`, menu: yes (Stores), flag `ff.inv.p1604`. Floorplan List. Source `src/client/modules/inv/SiteReturnsPage.jsx`.

Roles: The storekeeper makes and sends a return; the store manager approves it; BD may not open the page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p461-before-1280.png) | [After](p461-after-1280.png) |
| Tablet 768 × 1024 | [Before](p461-before-768.png) | [After](p461-after-768.png) |
| Phone 360 × 740 | [Before](p461-before-360.png) | [After](p461-after-360.png) |

Baseline at `625d963f` as SK (synthetic `movementSeed` data: project Tower M with one site, cement (bag), a subcontractor with a work authorisation and a BOQ norm; store A (keepers sk and sk2, 300 bags at ₹40), store B (keeper sk2) and store C (keepers sk and sk2, 50 bags); an issue of 60 bags to Mason gang A and a free issue of 30 to the subcontractor, both handed over by OTP, 2 certified by QS; a site return of 20 sent; a transfer A→B of 60 approved by CM and dispatched, and a draft of 10; store C counted at 48 against a book of 50 and in review; a running count of store A (not frozen); scrap held (steel off-cuts, 40 kg) and a write-off of torn bags sent for approval). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: an empty return, a missing reason and a quantity above what is out came back from the server one at a time; a return made but not sent (the connection dropped between the two calls) was made again on retry; withdraw and cancel asked their reason in a browser prompt; the return had no read time and no line total; the list search was lost on Back.

## Hooks and services traced

- `GET /inv/issues/{id}` (what is still out), `POST /inv/site-returns`, `POST /inv/site-returns/{id}/{submit|withdraw|cancel|print}`, `GET /inv/site-returns/{id}` and its history.
- The list service with `inv.site_returns`; the workflow decision through `Decide`.

## Changes (no role or business effect)

- The return checked first (`checkSiteReturn`): a reason of 5 or more, at least one line, no line above what was issued and not yet returned; said in one summary linked to the line; the lines chosen counted.
- The values kept when the connection drops; a return made but not sent is said with its number and sending again only sends it.
- Withdraw and cancel ask their reason on the page; the decision asks why before a return or rejection; “Read on … at …”; the lines add up when they share a unit.
- The list search, sort and page in the address and kept on Back.

## Acceptance checks (`e2e/w08-stores-movement.spec.js`, FR-301)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing typed | SK | on | No request; “at least one line” and the reason said | Pass |
| Above what is out | SK | on | Said, no request; the link moves to the line | Pass |
| Connection lost | SK | on | “could not be reached” said, quantity and reason kept | Pass |
| Made, sending failed | SK | on | Number said; sending again makes no second return (one row) | Pass |
| Withdraw | SK | on | Short reason said on the page; then withdrawn | Pass |
| Refused without a reason | STOREMGR | on | Reason asked, no request; approved | Pass |
| Conservation | STOREMGR | on | Issue line: 60 issued, 20 returned (40 still out) | Pass |
| Search and Back | SK | on | Search and row kept | Pass |
| Restricted role | BD | on | No access, names `inv.site_return.view` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): quantity and value are conserved across issue, return and transfer (issued = still out + returned; dispatched = received + damaged + short + on the road); a count is approved before it adjusts (final = book + variance); the CSV and PDF totals stay the server's; a record is made once; route parameters, data shape and role access are unchanged. India time.

Seed note: the running count of store A is made without the freeze, because a frozen count rightly stops issues and returns of the items it counts (“… is being counted …: it cannot move until the count is closed”).

Other checks run for this change:
- gates: `design_literals`, `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `movementSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-movement-checks.test.js` (return, reconcile, transfer, dispatch, receipt, count plan, counts, reasons, scrap, disposal and invoice checks): 8 passed; the full unit suite: 2223 tests, 2205 passed, 17 skipped, 1 failed (tst-catalogue: nine in ten tests must name their part; the stores check tests did not, 0.8967 — fixed in the next commit by naming their part, 0.9039);
- E2E `w08-stores-movement` (FR-301 to FR-310): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop and mobile: `inv-asset`, `inv-count` (the adjustment is now confirmed), `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-stock`, `inv-transfer` (discrepancies resolved on the reason panel), `offline-pack66`, `w08-stores-reports`, `w08-stores-inward`, `w08-stores-movement`: 58 passed, 30 skipped by design; `ui-v3` and `a0-visual` limited to the ten routes: baselines refreshed (light, dark, high contrast), then run again against them: 4 passed.

Commit: `9f0abc19` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P462.
