# P429 Expediting Dashboard

The registered route is `/proc/expediting`, permission `proc.expediting_plan.view`, menu: yes (Procurement), flag `ff.proc.p1507`. Floorplan Overview. Source `src/client/modules/proc/ExpeditingDashboardPage.jsx`.

Roles: Procurement, quality, planners and project managers watch long-lead items, late milestones, orders at risk, inspections due, shipments and blocked dispatches.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p429-before-1280.png) | [After](p429-after-1280.png) |
| Tablet 768 × 1024 | [Before](p429-before-768.png) | [After](p429-after-768.png) |
| Phone 360 × 740 | [Before](p429-before-360.png) | [After](p429-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project lost on reload; a table with nothing in it disappeared, so no data and zero could not be told apart; tiles not reconcilable with the tables; lateness in colour alone; no row headers; the scope not said.

## Hooks and services traced

- `GET /proc/expediting/projects`, `GET /proc/expediting/dashboard?projectId`.

## Changes (no role or business effect)

- The project in the address; the scope said (`xd-scope`).
- Tiles as the server's counts; each section keeps its heading and either says there is nothing (`*-empty`) or counts its rows in the table foot, so each tile and its drill-down reconcile; lateness and overdue in words; the document as the row header; labelled regions; “Read on … at …”.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-269)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tiles and tables | PROCIC | on | Each tile of 0 has its “none” line; each other tile equals its table's row count | Pass |
| No data against zero | PROCIC | on | An empty section says so instead of disappearing; the tile stays 0 | Pass |
| Project kept | PROCIC | on | In the address and on reload; the scope names it | Pass |
| Restricted role | BD | on | No access, names `proc.expediting_plan.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed rate and rank with L1 written out; a partial quantity is allowed on a statement award, a call-off and an entry sheet, never more than is left (a call-off is checked against the contract's remaining quantity, an amendment never below what was received); a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers are offered; the committed value is posted and released by the server on approval and closing; the PO lifecycle (draft, approval, sent, acknowledged, delivered, short-closed, amended) stays the server's; every order keeps its trace to the receipt and the invoice through its document flow, received and balance quantities shown on each line. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 933), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-orders-checks.test.js` (award, justification, negotiation, advance, order, amendment, rate contract, index, service order, entry sheet, plan, milestone, every key worded in English and Hindi): 10 passed; the full unit suite: 2,193 tests, 2,176 passed, 17 skipped, 0 failed;
- E2E `w08-proc-orders` (FR-261 to FR-270): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-cs`, `proc-po`, `proc-rc`, `proc-xpd`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P430.
