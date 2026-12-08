# P414 Run MRP

The registered route is `/proc/mrp`, permission `proc.run.view`, menu: yes (Procurement), flag `ff.proc.p1502`. Floorplan Report. Source `src/client/modules/proc/MrpPage.jsx`.

Roles: The planner and procurement in-charge (PLAN, PROCIC) run MRP for a project; the procurement manager reads and exports runs.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p414-before-1280.png) | [After](p414-after-1280.png) |
| Tablet 768 × 1024 | [Before](p414-before-768.png) | [After](p414-after-768.png) |
| Phone 360 × 740 | [Before](p414-before-360.png) | [After](p414-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the run parameters checked only by the server and lost on reload; the result without totals; the drill-down leaving the focus behind; a failed export swallowed; a cancel through a browser prompt; no row headers.

## Hooks and services traced

- `GET /proc/runs/options`, `GET /proc/runs?filter[projectId]`, `POST /proc/runs`, `POST /proc/runs/:id/submit`, `GET /proc/runs/:id`.
- `GET /proc/runs/:id/export?kind=RESULT&format`, `GET /proc/runs/:id/print` (through `procFile`).

## Changes (no role or business effect)

- The project, horizon, buffer and make-to-order choice in the address; the shortage-only switch (`only`) in the address.
- `checkRun`: 1 to 52 weeks, a buffer of 0 to 60 days; said in `mrp-error`.
- The result with a totals row (`run-total-gross|net|proposed`) summed from the rows shown.
- The drill moves focus to its heading and returns it to the row; exports say why they failed.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-254)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Horizon 60, buffer −1 | PLAN | on | Both said, nothing sent; kept on reload | Pass |
| The server's completed run | PLAN | on | COMPLETED, India time | Pass |
| Totals reconcile | PLAN | on | Net total equals the sum of the rows | Pass |
| Date and scope | PLAN | on | Only the project and horizon in the address are reported | Pass |
| Drill and back | PLAN | on | Focus to the activity heading, back to the row | Pass |
| Limited connectivity | PLAN | on | XLSX fails: said; CSV downloads | Pass |
| Restricted role | BD | on | No access, names `proc.run.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P415.
