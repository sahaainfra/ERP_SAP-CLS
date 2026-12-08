# P424 PO Amendment

The registered route is `/proc/po-amend`, permission `proc.purchase_order.amend`, menu: yes (Procurement), flag `ff.proc.p1505`. Floorplan Form. Source `src/client/modules/proc/PoAmendPage.jsx`.

Roles: Procurement (PROCIC, PROCMGR) amends an approved order (quantities, rates, discounts, dates, payment terms) and sends it for approval; the approvers compare before and after; others read the comparison.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p424-before-1280.png) | [After](p424-after-1280.png) |
| Tablet 768 × 1024 | [Before](p424-before-768.png) | [After](p424-after-768.png) |
| Phone 360 × 740 | [Before](p424-before-360.png) | [After](p424-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the compare button disabled until a reason was typed, without saying why; a quantity below what was received sent to the server; discard and withdraw through a browser prompt; the comparison without row headers or totals; inline sizes.

## Hooks and services traced

- `GET /proc/purchase-orders/:id`, `GET /proc/purchase-orders/:id/amendments/:aid`.
- `POST /proc/purchase-orders/:id/amend`, `POST /proc/purchase-orders/:id/amendments/:aid/{submit,discard,withdraw}`, `POST /workflow/tasks/:id/act`.

## Changes (no role or business effect)

- `checkPoAmend`: a reason of 5 to 1,000, something changed, a quantity above zero and never below what was received, a rate, a discount of 0 to 100, a date; in `amend-error`, linked to each control; the button always pressable.
- The comparison says when it was read, has the changes and lines with row headers and the totals before and after in the table foot; sending asked first with the change in value (`cls.amendSendAsk`); discard and withdraw say why on the page; the decision through `Decide`.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-264)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Compare with nothing changed and no reason | PROCIC | on | Both said, nothing sent | Pass |
| 150 bags against 200 received | PROCIC | on | “below what was received” said, focus to the quantity, nothing sent | Pass |
| 500 bags with a reason | PROCIC | on | The comparison with different before and after totals | Pass |
| Send asked first | PROCIC | on | The question names the order | Pass |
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

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P425.
