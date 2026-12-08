# P422 Purchase Orders

The registered route is `/proc/purchase-orders`, permission `proc.purchase_order.view`, menu: yes (Procurement), flag `ff.proc.p1505`. Floorplan List report. Source `src/client/modules/proc/PurchaseOrdersPage.jsx`.

Roles: Procurement (PROCIC) makes and sends orders; the procurement manager and the value-based approvers approve them; commercial and finance approve advances; QS, audit and the storekeeper read them (the storekeeper without rates).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p422-before-1280.png) | [After](p422-after-1280.png) |
| Tablet 768 × 1024 | [Before](p422-before-768.png) | [After](p422-after-768.png) |
| Phone 360 × 740 | [Before](p422-before-360.png) | [After](p422-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: an advance checked only by the server; withdraw, short-close and cancel through a browser prompt; send, resend and delete not asked first (or asked by `window.confirm`); a failed print swallowed; lines, amendments, dispatches and receipts without row headers; history in raw ISO text; inline sizes; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/purchase-orders` (ListReport `proc.purchase_orders`, now `address`).
- `GET|DELETE /proc/purchase-orders/:id`, `POST /proc/purchase-orders/:id/{submit,withdraw,short-close,cancel,resend,advances}`.
- `GET /proc/purchase-orders/:id/history`, `GET /proc/purchase-orders/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/act`.

## Changes (no role or business effect)

- The list in the address; the order kept on Back.
- `checkAdvance`: an amount above zero with 2 decimals and a reason of 5 to 500; asked first with the amount (`cls.advanceAsk`).
- Sending (`cls.sendAsk`), sending again (`cls.resendAsk`, names the vendor) and deleting asked first; withdrawing, short-closing and cancelling say why in `po-reason-panel`.
- Lines with the item as the row header and received and balance columns; amendments, dispatches and receipts with row headers in labelled regions; “Read on … at …”; India time; prints through `procFile`.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-262)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's approved order | PROCIC | on | APPROVED, 200 received and 400 left on the line, one receipt | Pass |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| An advance of 0 with no reason | PROCIC | on | Both said, focus to the amount, nothing sent | Pass |
| Send again asked first | PROCIC | on | The question names Ambuja; cancel shows no new link | Pass |
| Short-close with a short reason | PROCIC | on | “5 characters” said in the panel, nothing sent | Pass |
| A print that cannot reach the server | PROCIC | on | “could not be reached” said | Pass |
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

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P423.
