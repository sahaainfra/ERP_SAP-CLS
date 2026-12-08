# P411 Material Requests

The registered route is `/proc/material-requests`, permission `proc.material_request.view`, menu: yes (Procurement), flag `ff.proc.p1501`. Floorplan List report. Source `src/client/modules/proc/MaterialRequestsPage.jsx`.

Roles: The site engineer (SE) raises a request and sends it; the construction manager (CM) approves it; the stores and procurement in-charge (PROCIC, PROCMGR) meet it from stock or turn it into a requisition; directors and audit read it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p411-before-1280.png) | [After](p411-after-1280.png) |
| Tablet 768 × 1024 | [Before](p411-before-768.png) | [After](p411-after-768.png) |
| Phone 360 × 740 | [Before](p411-before-360.png) | [After](p411-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: meeting a request from stock checked only by the server (one line of error, what was typed lost); withdraw and cancel through a browser prompt, send asked by `window.confirm` only; a failed print swallowed; times as raw ISO text; lines and history without row headers; sizes as inline styles; the list's search and page lost on Back.

## Hooks and services traced

- `GET /proc/material-requests` (ListReport `proc.material_requests`, now `address`).
- `GET /proc/material-requests/:id`, `GET /proc/material-requests/availability`, `POST /proc/material-requests/:id/{submit,withdraw,cancel,amend,fulfil}`.
- `GET /proc/material-requests/:id/history`, `GET /proc/material-requests/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/{approve,return,reject}` (decide).

## Changes (no role or business effect)

- The list's search, sort and page in the address; the record kept on Back.
- `checkFulfil`: at least one line, each above zero and not above what is still open (a part is allowed), the store chosen for a transfer; in a summary linked to each field (`mr-error`).
- Sending asked first; withdrawing and cancelling say why in a `ReasonPanel` (`mr-reason-panel`); every action with a working label and never sent twice (`useAct`).
- The print through `procFile`: a failure is said with its support reference.
- “Read on … at …” (`mr-asof`), lines and history with row headers in India time.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-251)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's approved request | PROCIC | on | APPROVED, lines and history with row headers, India time | Pass |
| The search kept on Back | PROCIC | on | Search and rows the same after opening a request | Pass |
| More than is open; a transfer without a store | PROCIC | on | “still open” and “store to transfer from” said, focus moves to the store, nothing sent | Pass |
| A part met from the yard | PROCIC | on | Saved, the rest stays open | Pass |
| Limited connectivity | PROCIC | on | The print fails: “could not be reached” said | Pass |
| Send asked first, withdraw with a short reason | SE | on | Cancel keeps DRAFT; OK sends; a short reason said in the panel, a full one withdraws | Pass |
| Restricted role | BD | on | No access, names `proc.material_request.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P412.
