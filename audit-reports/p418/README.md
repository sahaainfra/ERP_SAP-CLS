# P418 Requests for Quotation

The registered route is `/proc/rfqs`, permission `proc.rfq.view`, menu: yes (Procurement), flag `ff.proc.p1503`. Floorplan List report. Source `src/client/modules/proc/RfqsPage.jsx`.

Roles: Procurement (PROCIC) issues RFQs, keeps their clarifications and due dates, and compares the quotations; the procurement manager approves; the project manager reads them without rates.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p418-before-1280.png) | [After](p418-after-1280.png) |
| Tablet 768 × 1024 | [Before](p418-before-768.png) | [After](p418-after-768.png) |
| Phone 360 × 740 | [Before](p418-before-360.png) | [After](p418-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: amend and regret through browser prompts; re-issuing a link not asked; a question checked only by the server; the lowest marked by colour only; no row headers; raw ISO times.

## Hooks and services traced

- `GET /proc/rfqs` (ListReport `proc.rfqs`, now `address`), `GET /proc/rfqs/:id`.
- `POST /proc/rfqs/:id/{submit,issue,amend,clarifications,reissue,remind,regret}`, `POST /proc/rfqs/:id/clarifications/:cid/answer`.
- `GET /proc/rfqs/:id/comparison`, `GET /proc/rfqs/:id/history`, `GET /proc/rfqs/:id/print` (through `procFile`).

## Changes (no role or business effect)

- The list in the address; the record kept on Back.
- Amend in a panel with its due date (`checkAmend`) and reason; questions and answers checked (`checkQuestion`, `checkAnswer`).
- Issue, re-issue, regret and justify asked first; one action at a time.
- The comparison marks the lowest in words with a totals row; lines and history with row headers in India time.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-258)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The issued RFQ | PROCIC | on | ISSUED, 1 / 3 answered, India time | Pass |
| Comparison | PROCIC | on | The lowest said “Lowest” | Pass |
| A short question; an amend to a past date with a short reason | PROCIC | on | All said, nothing sent | Pass |
| Re-issue asked first | PROCIC | on | Cancel sends nothing | Pass |
| Amend and ask | PROCIC | on | Saved, the question listed | Pass |
| Rates hidden | PM | on | No comparison, no ₹ on the lines | Pass |
| Restricted role | BD | on | No access, names `proc.rfq.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P419.
