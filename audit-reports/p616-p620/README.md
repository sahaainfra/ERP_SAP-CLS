# P616–P620 · Quantity reconciliation, deviations and client RA bills

**Module and wave:** W10 / M-BILL (Discovery parts 22.02 and 22.03).

**Acceptance roles:**

- QS: prepares everything. That covers forecasts, deviation statements, extra items and RA bills, and exports.
- PM: decides deviations and extra items, approves bills, and exports. It does not create statements or bills.
- COMMGR: approves and exports client bills.
- SE: reads the reconciliation only.
- DIR: reads the registers without export.
- QCE: no access on every route.

No role was given new access. Pages now hide what the role's grants already refused.

**Data:** synthetic, from `billQtyWorld` in `e2e/ctr-fixture.js`. It has:

- A frozen contract BOQ: 2.1 RCC (100 cum, 95 certified, approaching), 2.2 steel (50 MT, 65 certified, over) and 2.3 formwork (200 sqm, 20 certified, within).
- One location and an active client contract.
- Project B, which has no BOQ, for the no-data state.
- A deviation statement, an extra item and a draft RA bill, all made through the API by the QS.

**Sizes:** desktop 1280×800, tablet 768×1024 and phone 360×740, in the role shell.

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's form and list report defaults. `baseline/` holds each route before the change (`e2e/bill-baseline-p616.spec.js`) and `result/` holds it after (`e2e/bill-qty-p616.spec.js`).

| Route | Brief | Permission · flag | Floorplan | Outcome | Result |
|---|---|---|---|---|---|
| `/bill/qty-recon` | P616 | `bill.qty_recon.view` · `ff.bill.p2202` | Form | These are kept in the address through reload, Back and shared links: the project, view, level, the "beyond the allowance" box and the open item. The forecast Save is enabled. A wrong quantity or a missing basis gives a summary, a message on each field and focus on the first, and keeps the values; a valid forecast saves. Export shows only with `bill.qty_recon.export` (hidden for SE). A failed export is said in the page; before, it failed silently. Project B shows "No items to show". A failed read of the projects now shows Retry; before, the project list was simply empty. The table is a labelled, focusable region with a caption. QCE is refused. | Pass |
| `/bill/qty-limits` | P617 | `bill.qty_recon.view` · `ff.bill.p2202` | Form | The project is kept in the address through reload; before, it was lost. The link from the reconciliation carries the project. 2.1 and 2.2 are listed and 2.3 is not. Project B shows the empty state. A failed read shows Retry. | Pass |
| `/bill/deviations` | P618 | `bill.deviation_statement.view` · `ff.bill.p2202` | List report | New shows only with `bill.deviation_statement.create` or `bill.extra_item.create`; before, PM and DIR saw it. Export shows only with the export grant; before, DIR saw it. The export is the list as shown (its search, every row and not the first 100), within the view and export grants and behind the flag. The list state is in the address, so Back keeps the search. Both the statement and extra item forms have Save enabled. A problem gives a summary, a message on each field (including the reason on each picked BOQ row) and focus, and keeps the values. Withdrawing an extra item asks for the reason in the page instead of a browser prompt; "Not now" returns the focus. SE is refused. | Pass |
| `/bill/client-bills` | P619 | `bill.client_bill.view` · `ff.bill.p2203` | List report | Prepare shows only with `bill.client_bill.create`; before, PM and DIR saw it. Export shows only with `bill.client_bill.export`; before, DIR saw it. The export is the filtered list, every row, within both grants and behind the flag. Back keeps the search. A failed read recovers with Retry. QCE is refused. | Pass |
| `/bill/client-bill-new` | P620 | `bill.client_bill.create` · `ff.bill.p2203` | Form | Save is enabled. Missing or wrong values give a summary, a message on each field and focus on the first, and keep the values. Those fields are the project, contract, period, GST from 0 to 100, LD, and each deduction's amount and reason, and each secured material. The field names match the server's (`manual.0.reason` and so on), so the server's own messages land on the field too. Each Remove names its row. The server's refusal (an unfinished bill on the contract) is shown and the values stay; once that bill is gone, the same values save a draft. PM is refused. | Pass |

Every route also passes `e2e/ctr-route-access.spec.js` at three sizes. That covers:

- QCE refused by direct link and by the menu
- QS reaching the route from the menu and by address
- recovery with Retry after an aborted read
- no sideways scroll
- 44 px targets
- axe (WCAG 2.1 AA)
- the flag turned off hides both the page and its menu entry

## Defects fixed

1. **Register exports capped at 100 rows.** The deviation statement, extra item and client bill list exports read one page of 100 rows. They now use the register export: every filtered row, within both the view and export grants. They are behind `ff.bill.p2202` and `ff.bill.p2203` and audited (`tests/bill-p616.test.js`).
2. **Actions shown without the grant.** New statement, New extra item and Prepare were shown to PM and DIR, and Export to DIR. All of these failed on the server.
3. **Silent disabled buttons.** The forecast, statement, extra item and RA bill forms stayed disabled without saying why. They now check on submit.
4. **Server field errors never shown on the fields.** The forms passed `error.fields.x` (a string) where `Field` expects the error object. The RA bill fields were also named `a0` and `r0` instead of the server's `manual.0.amount` and `manual.0.reason`.
5. **Filters lost on reload.** The reconciliation level and filters and the limits project were not in the address.
6. **A browser prompt** was used to withdraw an extra item.
7. **Limited connectivity.** A failed export on the reconciliation, and a failed read of its projects (also on the limits page), left the page silent or empty. Both now say so, and the read offers Retry.

## Next dependency

P621 onward (client bill certification and the bill abstract) builds on these registers. The `dependency-review` CI job still needs the dependency graph switched on in the repository's security settings.
