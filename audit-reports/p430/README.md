# P430 Expediting Plans

The registered route is `/proc/expediting-plans`, permission `proc.expediting_plan.view`, menu: yes (Procurement), flag `ff.proc.p1507`. Floorplan List report. Source `src/client/modules/proc/ExpeditingPlansPage.jsx`.

Roles: Procurement (PROCIC) makes a plan for an order and records progress; the procurement manager approves it; the vendor moves its milestones on its order link; quality, planners and project managers read it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p430-before-1280.png) | [After](p430-after-1280.png) |
| Tablet 768 × 1024 | [Before](p430-before-768.png) | [After](p430-after-768.png) |
| Phone 360 × 740 | [Before](p430-before-360.png) | [After](p430-after-360.png) |

Baseline at `324aaea3` as PROCMGR (synthetic `procOrdersSeed` data: project Tower O with one site, cement and steel, four vendors (one on hold), an approved requisition of 600 bags and 5,000 kg; a cement RFQ quoted by two of three invited vendors, its statement approved, the order from it approved and 200 of 600 bags received; a steel statement in draft; a direct order in draft; a steel rate contract approved (₹60/kg, 10,000 kg, ₹6,00,000) and a cement one in draft; a security service order approved (12 months × ₹40,000) with a month's entry sheet sent for certification; an expediting plan in draft on the cement order). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a milestone's dates saved unchecked (an actual date in the future went to the server); the plan form checked only by the server, the buttons disabled without saying why; withdraw, amend, close and cancel through a browser prompt; delete by `window.confirm`; a failed print swallowed; no row headers; inline sizes; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/expediting-plans` (ListReport `proc.expediting_plans`, now `address`).
- `GET|POST|PATCH|DELETE /proc/expediting-plans[/:id]`, `POST /proc/expediting-plans/:id/{submit,withdraw,amend,close,cancel}`, `PATCH /proc/expediting-plans/:id/milestones/:mid`.
- `GET /proc/expediting-plans/:id/history`, `GET /proc/expediting-plans/:id/print` (through `procFile`); `POST /workflow/tasks/:id/act`.

## Changes (no role or business effect)

- The list in the address; the plan kept on Back.
- `checkMilestone` (dates, an actual date not in the future, a note up to 500) per row, linked to its field, each row saving on its own with a working label; `checkPlan` (the order, the date required on site, transit 0 to 365, the expediter up to 60) in `xpn-error`.
- Sending and deleting asked first; the rest say why on the page; the decision through `Decide`.
- Milestones, activities, documents and linked papers with row headers; beyond-the-date and overdue in words; “Read on … at …”; India time; prints through `procFile`.

## Acceptance checks (`e2e/w08-proc-orders.spec.js`, FR-270)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's draft plan | PROCIC | on | DRAFT, milestones with row headers | Pass |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| An actual date three days ahead | PROCIC | on | “not in the future” said, focus to the date, nothing sent | Pass |
| Send asked first | PROCIC | on | Cancel keeps DRAFT, the question names the plan | Pass |
| A new plan with no order, no date, 400 days in transit | PROCIC | on | All three said, focus to the project, nothing sent | Pass |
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

Commit: `793b23a7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P431.
