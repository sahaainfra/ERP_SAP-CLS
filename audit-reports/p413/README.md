# P413 Consolidate MRs into PR

The registered route is `/proc/consolidate`, permission `proc.requisition.create`, menu: yes (Procurement), flag `ff.proc.p1501`. Floorplan Form. Source `src/client/modules/proc/ConsolidatePage.jsx`.

Roles: Procurement (PROCIC, PROCMGR) chooses approved material requests of one project and makes one draft requisition of them; QS and the site may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p413-before-1280.png) | [After](p413-after-1280.png) |
| Tablet 768 × 1024 | [Before](p413-before-768.png) | [After](p413-after-768.png) |
| Phone 360 × 740 | [Before](p413-before-360.png) | [After](p413-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project and the requests chosen lost on reload; preview with none chosen sent to the server; making the requisition not asked first; the preview without row headers; sizes as inline styles.

## Hooks and services traced

- `GET /proc/material-requests?filter[status]=APPROVED&filter[projectId]` (the requests that can be consolidated).
- `POST /proc/requisitions/consolidate/preview`, `POST /proc/requisitions/consolidate` (makes the draft requisition).

## Changes (no role or business effect)

- The project and the requests chosen in the address (`projectId`, `mr`); the count chosen (`con-count`).
- `checkConsolidate`: 1 to 50 requests; said in `con-error` before the preview.
- Making it asked first (`con.createAsk`), then opens the draft with its sources.
- The preview groups with row headers in a labelled region; “Read on … at …”.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-253)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| None chosen | PROCIC | on | “at least one material request” said, nothing sent | Pass |
| Chosen request kept on reload | PROCIC | on | Checked, “1 of 1” | Pass |
| Preview | PROCIC | on | One group, OPCX as the row header | Pass |
| Make asked first | PROCIC | on | Cancel stays; OK opens a DRAFT requisition naming the request | Pass |
| Restricted role | QS | on | No access, names `proc.requisition.create` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P414.
