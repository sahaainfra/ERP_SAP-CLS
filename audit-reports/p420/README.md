# P420 Quotation Entry

The registered route is `/proc/quotation-entry`, permission `proc.quotation.create`, menu: yes (Procurement), flag `ff.proc.p1503`. Floorplan List report. Source `src/client/modules/proc/QuotationEntryPage.jsx`.

Roles: Procurement (PROCIC) keys in the quotations vendors send on paper or by mail and records them; the comparison then uses their landed cost.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p420-before-1280.png) | [After](p420-after-1280.png) |
| Tablet 768 × 1024 | [Before](p420-before-768.png) | [After](p420-after-768.png) |
| Phone 360 × 740 | [Before](p420-before-360.png) | [After](p420-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the grid checked only by the server; record asked by `window.confirm` only; withdraw through a browser prompt; a partial offer not marked; no row headers; raw ISO times.

## Hooks and services traced

- `GET /proc/quotations` (ListReport `proc.quotations`, now `address`), `GET /proc/quotations/:id`.
- `GET /proc/rfqs?filter[status]=ISSUED`, `POST|PATCH /proc/quotations[/:id]`, `POST /proc/quotations/:id/submit` (record), `GET /proc/quotations/:id/history`, `GET /proc/quotations/:id/print` (through `procFile`).

## Changes (no role or business effect)

- `checkQuote`: the RFQ and vendor, validity not before today, delivery in 0 to 1000 whole days, at least one line offered, rates and charges of zero or more with 2 decimals, discount and GST of 0 to 100.
- Each grid cell has its own id (`qe-<field>-<line>`) the summary links to.
- Recording asked first (`qe.recordAsk`); a partial offer marked (`quote-partial`); the server's answer to a second quotation said with what was typed kept.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-260)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The draft quotation of 500 of 600 | PROCIC | on | DRAFT, partial marked, India time, row headers | Pass |
| Past validity, 120 % discount, 2.5 days | PROCIC | on | All three said, focus to the discount, nothing sent | Pass |
| Saved and recorded | PROCIC | on | Landed total shown; asked first; RECEIVED | Pass |
| A second quotation of the same vendor | PROCIC | on | The server's answer said, the rate kept | Pass |
| Restricted role | BD | on | No access, names `proc.quotation.create` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P421.
