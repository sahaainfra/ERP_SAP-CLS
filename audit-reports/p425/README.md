# P425 Open PO and Delivery Tracker

The registered route is `/proc/po-tracker`, permission `proc.purchase_order.view`, menu: yes (Procurement), flag `ff.proc.p1505`. Floorplan Report. Source `src/client/modules/proc/PoTrackerPage.jsx`.

Roles: Procurement, project managers and the stores follow every open delivery by due date and each vendor's delivery performance.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p425-before-1280.png) | [After](p425-after-1280.png) |
| Tablet 768 × 1024 | [Before](p425-before-768.png) | [After](p425-after-768.png) |
| Phone 360 × 740 | [Before](p425-before-360.png) | [After](p425-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project and the overdue-only choice lost on reload; the tiles not reconcilable with the rows; lateness in colour alone; no row headers; the scope of what is shown not said.

## Hooks and services traced

- `GET /proc/projects`, `GET /proc/purchase-orders/tracker?projectId&overdueOnly`, `GET /proc/purchase-orders/performance`.

## Changes (no role or business effect)

- The project and the overdue-only choice in the address (`projectId`, `overdue`); the scope said (`trk-scope`).
- Tiles as counts (the server's); the table foot counts the rows shown and those overdue so they can be compared; lateness in words (“late by N days”, “on track”); the order as the row header; the vendor performance with the vendor as the row header; both in labelled regions; “Read on … at …”.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-265)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tile and rows | PROCIC | on | Open deliveries equals the rows shown; overdue shown equals the late rows | Pass |
| Project and overdue only | PROCIC | on | Both in the address and kept on reload; the scope names the project and “overdue only” | Pass |
| No result | PROCIC | on | Nothing late: the empty answer said, the overdue tile 0 | Pass |
| No cross-scope reporting | PROCIC | on | Only the chosen project's deliveries; the project list is the server's visible ones | Pass |
| Restricted role | BD | on | No access, names `proc.purchase_order.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed rate and rank with L1 written out; a partial quantity is allowed on a statement award, a call-off and an entry sheet, never more than is left (a call-off is checked against the contract's remaining quantity, an amendment never below what was received); a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers are offered; the committed value is posted and released by the server on approval and closing; the PO lifecycle (draft, approval, sent, acknowledged, delivered, short-closed, amended) stays the server's; every order keeps its trace to the receipt and the invoice through its document flow, received and balance quantities shown on each line. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 933), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-orders-checks.test.js` (award, justification, negotiation, advance, order, amendment, rate contract, index, service order, entry sheet, plan, milestone, every key worded in English and Hindi): 10 passed; the full unit suite: 2,193 tests, 2,176 passed, 17 skipped, 0 failed;
- E2E `w08-proc-orders` (FR-261 to FR-270): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-cs`, `proc-po`, `proc-rc`, `proc-xpd`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P426.
