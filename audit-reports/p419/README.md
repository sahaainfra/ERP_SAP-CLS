# P419 Create RFQ

The registered route is `/proc/rfq-new`, permission `proc.rfq.create`, menu: yes (Procurement), flag `ff.proc.p1503`. Floorplan Form. Source `src/client/modules/proc/RfqNewPage.jsx`.

Roles: Procurement (PROCIC, PROCMGR) makes an RFQ from approved requisition lines and invites approved vendors; QS may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p419-before-1280.png) | [After](p419-after-1280.png) |
| Tablet 768 × 1024 | [Before](p419-before-768.png) | [After](p419-after-768.png) |
| Phone 360 × 740 | [Before](p419-before-360.png) | [After](p419-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the form checked only by the server, one error at a time; a quantity above what is left only refused after sending; no count of what is chosen; 14 inline styles; no row headers.

## Hooks and services traced

- `GET /proc/rfqs/options?projectId&prLineIds` (the approved requisition lines and what is left), `GET /proc/rfqs/vendors?projectId&prLineIds&q`.
- `POST|PATCH /proc/rfqs[/:id]`.

## Changes (no role or business effect)

- `checkRfq`: title 3 to 200, a due date not before today, validity 1 to 365, 1 to 300 lines each above zero and not above what is left (a part allowed), at most 50 vendors, a justification of 20 or more.
- A vendor on hold cannot be chosen; the count of lines and vendors chosen (`rfn-count`).
- Lines with the requisition as the row header; the summary linked to each control.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-259)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Short title, past date, no line | PROCIC | on | All three said, focus to the title, nothing sent | Pass |
| 5,000 asked of 1,000 left | PROCIC | on | “left to order” said | Pass |
| Vendor on hold | PROCIC | on | Cannot be chosen | Pass |
| A partial 150 with three vendors | PROCIC | on | Saved as DRAFT with 150 | Pass |
| Restricted role | QS | on | No access, names `proc.rfq.create` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P420.
