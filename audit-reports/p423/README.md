# P423 Create PO

The registered route is `/proc/po-new`, permission `proc.purchase_order.create`, menu: yes (Procurement), flag `ff.proc.p1505`. Floorplan Form. Source `src/client/modules/proc/PoNewPage.jsx`.

Roles: Procurement (PROCIC, PROCMGR) makes an order from an approved statement, as a call-off from a rate contract, or direct with a reason; nobody else may.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p423-before-1280.png) | [After](p423-after-1280.png) |
| Tablet 768 × 1024 | [Before](p423-before-768.png) | [After](p423-after-768.png) |
| Phone 360 × 740 | [Before](p423-before-360.png) | [After](p423-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the form checked only by the server, one error at a time; the save button disabled until some fields were filled, without saying why; a call-off above what is left on the contract sent to the server; lines as loose blocks; inline sizes.

## Hooks and services traced

- `GET /proc/projects`, `GET /proc/purchase-orders/options?projectId`.
- `POST /proc/purchase-orders` (from a statement, a rate contract or direct), `PATCH /proc/purchase-orders/:id` (a draft).

## Changes (no role or business effect)

- `checkPo`: the project, the statement or contract or vendor, a direct reason of 10 to 500, a call-off quantity above zero and not above what is left on the contract (a part is allowed), each direct line with a quantity, a rate, a discount of 0 to 100 and a date not past, and the terms (the two-digit GST state of supply the server asks for, an advance of 0 to 100, credit of 0 to 365 days, the texts within their lengths); in `pon-error`, linked to each control; the save always pressable.
- Contract lines in a labelled region with row headers; direct lines as fieldsets; what was typed kept when the server refuses.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-263)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Saved with nothing chosen | PROCIC | on | “approved comparative statement” said, focus to it, nothing sent | Pass |
| Direct with a short reason and no vendor | PROCIC | on | Both said | Pass |
| A call-off of 10,001 kg on a contract with 10,000 left, no state code | PROCIC | on | “more than is left” and the state code said, nothing sent | Pass |
| A call-off of 2,500 kg | PROCIC | on | Saved as DRAFT, 2,500 on the line | Pass |
| The server refusing a field | PROCIC | on | Its message on the field, what was typed kept | Pass |
| Restricted role | BD | on | No access, names the order permission | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed rate and rank with L1 written out; a partial quantity is allowed on a statement award, a call-off and an entry sheet, never more than is left (a call-off is checked against the contract's remaining quantity, an amendment never below what was received); a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers are offered; the committed value is posted and released by the server on approval and closing; the PO lifecycle (draft, approval, sent, acknowledged, delivered, short-closed, amended) stays the server's; every order keeps its trace to the receipt and the invoice through its document flow, received and balance quantities shown on each line. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 933), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-orders-checks.test.js` (award, justification, negotiation, advance, order, amendment, rate contract, index, service order, entry sheet, plan, milestone, every key worded in English and Hindi): 10 passed; the full unit suite: 2,193 tests, 2,176 passed, 17 skipped, 0 failed;
- E2E `w08-proc-orders` (FR-261 to FR-270): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-cs`, `proc-po`, `proc-rc`, `proc-xpd`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P424.
