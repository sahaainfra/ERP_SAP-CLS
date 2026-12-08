# P421 Comparative Statements

The registered route is `/proc/comparative-statements`, permission `proc.comparative_statement.view`, menu: yes (Procurement), flag `ff.proc.p1504`. Floorplan List report. Source `src/client/modules/proc/ComparativeStatementsPage.jsx`.

Roles: Procurement (PROCIC, PROCMGR) generates the statement from the quotations, chooses the award and negotiates; the procurement manager, the project manager and, by value, the commercial manager and directors approve it; finance and audit read it; site roles may not see it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p421-before-1280.png) | [After](p421-after-1280.png) |
| Tablet 768 × 1024 | [Before](p421-before-768.png) | [After](p421-after-768.png) |
| Phone 360 × 740 | [Before](p421-before-360.png) | [After](p421-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the award by hand, the justification and a negotiation round checked only by the server; withdraw, amend and cancel through a browser prompt; delete asked by `window.confirm`; a failed print swallowed; the selected cell marked by colour alone through an inline style; the item column and the vendor totals without row headers; history in raw ISO text; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/comparative-statements` (ListReport `proc.comparative_statements`, now `address`).
- `GET /proc/comparative-statements/rfqs`, `POST /proc/comparative-statements`, `GET|PATCH|DELETE /proc/comparative-statements/:id`, `POST /proc/comparative-statements/:id/{submit,withdraw,amend,cancel,negotiations}`.
- `GET /proc/comparative-statements/:id/history`, `GET /proc/comparative-statements/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/act` (approve, return, reject).

## Changes (no role or business effect)

- The list's search, sort and page in the address; the statement kept on Back.
- `checkCsPicks` (quantities of zero or more with 3 decimals, at least one vendor), `checkCsJustification` (a reason and 20 characters when not the L1, at most 2,000) and `checkNegotiation` (the vendor, 5 to 1,000); in `cs-error`, linked to each control.
- Sending and deleting asked first; withdrawing, amending and cancelling say why in a panel (`cs-reason-panel`); the decision through `Decide`; one action at a time with a working label.
- The matrix in a labelled region with the item as the row header, the awarded cell marked by a class and in words, the vendor totals in the table foot; “Read on … at …”; history in India time; prints through `procFile`.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-261)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's approved statement | PROCIC | on | APPROVED, OPCO as the row header, two vendor totals, India time | Pass |
| The search kept on Back | PROCIC | on | Same search and rows after opening the draft | Pass |
| An award giving nobody a quantity | PROCIC | on | “at least one vendor” said, focus to the first quantity, nothing sent | Pass |
| A negotiation round without vendor or note | PROCIC | on | Both said, nothing sent | Pass |
| Send asked first | PROCIC | on | Cancel keeps DRAFT, the question names the statement | Pass |
| A print that cannot reach the server | PROCIC | on | “could not be reached” said | Pass |
| Restricted role | BD | on | No access, names `proc.comparative_statement.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed rate and rank with L1 written out; a partial quantity is allowed on a statement award, a call-off and an entry sheet, never more than is left (a call-off is checked against the contract's remaining quantity, an amendment never below what was received); a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers are offered; the committed value is posted and released by the server on approval and closing; the PO lifecycle (draft, approval, sent, acknowledged, delivered, short-closed, amended) stays the server's; every order keeps its trace to the receipt and the invoice through its document flow, received and balance quantities shown on each line. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 933), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-orders-checks.test.js` (award, justification, negotiation, advance, order, amendment, rate contract, index, service order, entry sheet, plan, milestone, every key worded in English and Hindi): 10 passed; the full unit suite: 2,193 tests, 2,176 passed, 17 skipped, 0 failed;
- E2E `w08-proc-orders` (FR-261 to FR-270): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-cs`, `proc-po`, `proc-rc`, `proc-xpd`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P422.
