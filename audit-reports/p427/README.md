# P427 Service Orders

The registered route is `/proc/service-orders`, permission `proc.service_order.view`, menu: yes (Procurement), flag `ff.proc.p1506`. Floorplan List report. Source `src/client/modules/proc/ServiceOrdersPage.jsx`.

Roles: Procurement (PROCIC) makes service orders; the procurement manager and the value-based approvers approve them; site engineers certify entry sheets against them; commercial reads them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p427-before-1280.png) | [After](p427-after-1280.png) |
| Tablet 768 × 1024 | [Before](p427-before-768.png) | [After](p427-after-768.png) |
| Phone 360 × 740 | [Before](p427-before-360.png) | [After](p427-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the form checked only by the server, the save disabled without saying why; withdraw, amend, close and cancel through a browser prompt; delete by `window.confirm`; a failed print swallowed; no lines total; no row headers; inline sizes; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/service-orders` (ListReport `proc.service_orders`, now `address`).
- `GET /proc/service-orders/options?projectId`, `GET|POST|PATCH|DELETE /proc/service-orders[/:id]`, `POST /proc/service-orders/:id/{submit,withdraw,amend,close,cancel}`.
- `GET /proc/service-orders/:id/history`, `GET /proc/service-orders/:id/print` (through `procFile`).

## Changes (no role or business effect)

- The list in the address; the order kept on Back.
- `checkSo`: the project, the vendor, a title of 3 to 200, a scope of 10 to 3,000, the end not before the start, each line described (2 to 300) with a quantity and a rate; in `son-error`, linked to each control; a running total on the form.
- Sending and deleting asked first; the rest say why on the page.
- Lines with the service as the row header and a total in the foot that matches the order value; entry sheets with row headers; “Read on … at …”; India time; prints through `procFile`.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-267)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's approved order | PROCIC | on | APPROVED, lines total ₹4,80,000 equal to the value, the entry sheet as a row header | Pass |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| No vendor, a short scope, dates reversed, a one-letter line | PROCIC | on | All four said, focus to the vendor, nothing sent | Pass |
| Restricted role | BD | on | No access, names `proc.service_order.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed rate and rank with L1 written out; a partial quantity is allowed on a statement award, a call-off and an entry sheet, never more than is left (a call-off is checked against the contract's remaining quantity, an amendment never below what was received); a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers are offered; the committed value is posted and released by the server on approval and closing; the PO lifecycle (draft, approval, sent, acknowledged, delivered, short-closed, amended) stays the server's; every order keeps its trace to the receipt and the invoice through its document flow, received and balance quantities shown on each line. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 933), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-orders-checks.test.js` (award, justification, negotiation, advance, order, amendment, rate contract, index, service order, entry sheet, plan, milestone, every key worded in English and Hindi): 10 passed; the full unit suite: 2,193 tests, 2,176 passed, 17 skipped, 0 failed;
- E2E `w08-proc-orders` (FR-261 to FR-270): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-cs`, `proc-po`, `proc-rc`, `proc-xpd`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P428.
