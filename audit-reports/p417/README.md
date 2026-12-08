# P417 Item Planning Parameters

The registered route is `/proc/item-params`, permission `proc.item_param.view`, menu: yes (Procurement), flag `ff.proc.p1502`. Floorplan List report. Source `src/client/modules/proc/ItemParamsPage.jsx`.

Roles: The planner keeps lead time, minimum order, pack and safety stock per item and sends them; the procurement manager approves them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p417-before-1280.png) | [After](p417-after-1280.png) |
| Tablet 768 × 1024 | [Before](p417-before-768.png) | [After](p417-after-768.png) |
| Phone 360 × 740 | [Before](p417-before-360.png) | [After](p417-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the form checked only by the server, what was typed lost on refusal; return and reject through a browser prompt; send by `window.confirm`; raw ISO times; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/item-params` (ListReport `proc.item_params`, now `address`).
- `GET|POST|PATCH|DELETE /proc/item-params[/:id]`, `POST /proc/item-params/:id/submit`, `GET /proc/item-params/:id/history`.
- `POST /workflow/tasks/:id/{approve,return,reject}`.

## Changes (no role or business effect)

- The list in the address; the record kept on Back.
- `checkParam`: the item (new only), lead time 0 to 730 whole days, quantities of zero or more, the start date, a note up to 500.
- Send asked first; return and reject need a reason of 5 on the page; the server's refusal said with what was typed kept.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-257)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The search kept on Back | PLAN | on | Same rows | Pass |
| Lead 800, MOQ −1 | PLAN | on | “0 to 730” and “zero or more” said, nothing sent | Pass |
| A second set from the same date | PLAN | on | The server's refusal said, the capacity note kept | Pass |
| Send asked first | PLAN | on | Cancel keeps DRAFT, OK sends | Pass |
| Return without a reason, then approve | PROCMGR | on | “5 characters” said; approved, history in India time | Pass |
| Restricted role | BD | on | No access, names `proc.item_param.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P418.
