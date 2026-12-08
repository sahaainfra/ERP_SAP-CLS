# P432 Shipments

The registered route is `/proc/shipments`, permission `proc.shipment.view`, menu: yes (Procurement), flag `ff.proc.p1507`. Floorplan List report. Source `src/client/modules/proc/ShipmentsPage.jsx`.

Roles: Procurement (PROCIC) plans, dispatches, tracks and delivers shipments; the expediter and project managers read them; BD may not see them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p432-before-1280.png) | [After](p432-after-1280.png) |
| Tablet 768 × 1024 | [Before](p432-before-768.png) | [After](p432-after-768.png) |
| Phone 360 × 740 | [Before](p432-before-360.png) | [After](p432-after-360.png) |

Baseline at `9162c897` as PROCMGR (synthetic `procVendorsSeed` data: projects Tower V (one site) and Tower W (nothing bought), cement and steel, two vendors (Ambuja Traders and Birla Dealers); an approved cement order of 2,000 bags (₹4,00,000) to Ambuja; five cement rate observations (₹390 to ₹410) and an MRP run with 100 bags still to buy; a final inspection in draft and a stage inspection passed and sent; a planned shipment of 100 bags and one in transit; Ambuja prequalified (cement, WEST, 80%) and on the approved list, and Birla's prequalification in draft with three sections scored; a safety score of 90 for last quarter, with Ambuja's scorecard computed). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a dispatch with an arrival before the dispatch or without a consignment note sent to the server; an empty tracking event sent; delivering and cancelling not asked or asked by a browser prompt; a shipment form that set state while drawing and did not show the balance left on the order; events in raw ISO text; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/shipments` (ListReport `proc.shipments`, now `address`).
- `POST /proc/shipments`, `GET|PATCH /proc/shipments/:id`, `POST /proc/shipments/:id/{dispatch,track,deliver,cancel}`.
- `GET /proc/expediting/orders?projectId=` (the balance left on each line).

## Changes (no role or business effect)

- The list's search, sort and page in the address; the shipment kept on Back.
- `checkShipment` (a quantity above zero and not more than the balance, a permit and its validity for an over-dimensional load), `checkDispatch` (the date, an arrival not before it, the consignment note) and `checkTrack` (a place, a note or a new arrival); in `sh-error` and `shn-error`.
- Delivering asked first; cancelling says why in a panel; the clearance refusal of the server said on the page and the shipment left as it was; one action at a time.
- The total quantity, the late flag and the events with India time as row headers; the form adds up what is to ship in its foot.

## Acceptance checks (`e2e/w08-proc-vendors.spec.js`, FR-272)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| An arrival before the dispatch | PROCIC | on | Said, nothing sent | Pass |
| A dispatch without the release note | PROCIC | on | The server's CP-PROC-07 said, still PLANNED | Pass |
| An empty tracking event, then a place | PROCIC | on | Said and nothing sent; then a second event in India time | Pass |
| Delivery asked first | PROCIC | on | Cancel keeps IN_TRANSIT, the question names the shipment; accepted, DELIVERED | Pass |
| More than the balance, a permit missing | PROCIC | on | Balance, permit and its validity said, foot 9,99,999, nothing sent | Pass |
| Restricted role | BD | on | No access, names `proc.shipment.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): an inspection result and its release note, the dispatch clearance (CP-PROC-07), the prequalification score (the weighted mean of the scored sections), the approved vendor list, the scorecard and its rating, the ranking, the rate benchmark and outliers, the exposure and every dashboard figure stay the server's; a duplicate or a retry is never sent twice (one action at a time, the server's own duplicate rules); a list, report or dashboard shows one project or category at a time and nothing of another. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 929), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-vendors-checks.test.js` (inspection, result, shipment, dispatch, tracking, prequalification, scorecard period, input and action, response, survey, correction, index and pasted lines, every key worded in English and Hindi): 8 passed; the full unit suite: 2,201 tests, 2,184 passed, 17 skipped, 0 failed;
- E2E `w08-proc-vendors` (FR-271 to FR-280): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-xpd`, `proc-vnd`, `proc-rti`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first; the suspension reason is given on the page);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `63381efe` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P433.
