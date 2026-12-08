# P412 Purchase Requisitions

The registered route is `/proc/requisitions`, permission `proc.requisition.view`, menu: yes (Procurement), flag `ff.proc.p1501`. Floorplan List report. Source `src/client/modules/proc/RequisitionsPage.jsx`.

Roles: Procurement (PROCIC) and the site engineer raise requisitions, from requests or direct with a reason; the procurement manager and the value-based approvers approve them; rates are hidden from those who may not see cost.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p412-before-1280.png) | [After](p412-after-1280.png) |
| Tablet 768 × 1024 | [Before](p412-before-768.png) | [After](p412-after-768.png) |
| Phone 360 × 740 | [Before](p412-before-360.png) | [After](p412-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the new requisition form checked only by the server, one error at a time; withdraw, cancel and return through a browser prompt; a failed print swallowed; times as raw ISO text; no row headers; 19 inline styles; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/requisitions` (ListReport `proc.requisitions`, now `address`).
- `GET /proc/requisitions/options`, `GET /proc/requisitions/rate`, `GET|POST|PATCH /proc/requisitions[/:id]`, `GET /proc/requisitions/:id/checks`, `POST /proc/requisitions/:id/{submit,withdraw,cancel}`.
- `GET /proc/requisitions/:id/history`, `GET /proc/requisitions/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/{approve,return,reject}`.

## Changes (no role or business effect)

- The list in the address; the record kept on Back.
- `checkPr`: the project, a date not before today, a direct reason of 10 or more (and an emergency reason), 1 to 300 lines each with a quantity above zero, a unit, the service described, a rate of zero or more with 2 decimals; in `prn-error`, linked to each control.
- Sending asked first (`pr.sendNewAsk`, `pr.sendAsk`); reasons in a panel; one action at a time.
- Prints through `procFile`; India time; lines, figures and history with row headers.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-252)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's approved requisition | PROCIC | on | APPROVED, 1,000 bags, row headers, India time | Pass |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| A direct requisition with a past date, no reason, zero quantity, no service | PROCIC | on | All four said, focus moves to the date, nothing sent | Pass |
| A service with no rate anywhere | PROCIC | on | The server's “enter an estimated rate” said on the line, what was typed kept | Pass |
| Send asked first | PROCIC | on | Cancel sends nothing; saved as DRAFT with its reason | Pass |
| Restricted role | BD | on | No access, names `proc.requisition.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P413.
