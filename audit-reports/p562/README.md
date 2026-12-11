# P562 Safety Equipment Register

The W09 / M-HSE list report at `/hse/equipment` was captured at baseline `d93ab902a28e2fe611b59191ff61c13f7dc95e28`. Both screenshot sets use the CSUP role, the enabled `ff.hse.p1904` rollout and the same two synthetic extinguishers.

| Chromium viewport | Baseline CSUP | Updated CSUP |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The baseline list received the equipment service's record fields, while the table expected different names for type, location, expiry and last inspection. The site column needed the site code. The register now supplies those values under the existing column names and keeps the original API fields. Equipment tags open the existing scoped record API in a read-only detail view. Browser Back restores the list search, sort, filter and page.

HSEE and CSUP both have `hse.equipment.view`. Only a user with `hse.equipment.create` loads the registration options and sees the form. HSEE can register equipment. A failed lookup offers Retry and retains the entered tag. After a lost create response, retrying the same form reuses the request key. The successful save clears the equipment fields and retains the selected project and site. HRM is denied. Disabling the rollout removes the menu entry and blocks direct access.

The route has no registered export, bulk action, print or approval. Its record detail is read-only. Editing, retirement, deletion and inspection recording are service operations outside this page's original actions. A future inspection-entry UI would need separate HSE owner acceptance covering the inspector's project permissions, inspection evidence, expiry after refill and removal from service after a failed inspection.

The named prompt contract, module contract, standalone list floorplan and execution guide were unavailable in the checkout. The shared ListReport and repository UI v3 design and mobile standard supplied the floorplan defaults. On 11 December 2026, the requester approved the P562 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation and tests are in `84a71b8b1da1e29ba3cc9e2d98ad99bcc2cf2d86`. Route fixtures exercise search, an empty result, a saved view, focus returning from the phone filter sheet, horizontal overflow and a 44-pixel record link. A 27-record filtered fixture opens the last page, reads a record, and checks the restored query and page. A second fixture interrupts the options request and discards the response to a successful create. Retrying must leave one equipment record and reuse the original request key. The service regression also checks the list columns after a linked inspection fails and verifies that CSUP cannot load registration options.

All six equipment browser cases passed on the committed implementation. Camp, ESG and the broader safety workflow also passed on each viewport. An earlier phone assertion expected the type as standalone table-cell text. The phone displayed it as a labeled field inside the card link. The corrected test checks both native representations. The production build, typecheck, changed-file ESLint and all 33 HSE service cases passed.

GitHub main advanced through P561 during verification. Integrated revision `1291752f441579961a0d364a0dd69b0f727a899f` includes those changes. All 36 service tests and 15 browser cases passed on that revision, as did the production build, typecheck and changed-file lint. The updated screenshots above are from that integrated run.
