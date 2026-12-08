# P431 Inspections

The registered route is `/proc/inspections`, permission `proc.inspection.view`, menu: yes (Procurement), flag `ff.proc.p1507`. Floorplan List report. Source `src/client/modules/proc/InspectionsPage.jsx`.

Roles: Quality engineers (QCE) call, record and send inspections; a second quality engineer or the quality manager releases them; procurement and project managers read them; BD may not see them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p431-before-1280.png) | [After](p431-after-1280.png) |
| Tablet 768 × 1024 | [Before](p431-before-768.png) | [After](p431-after-768.png) |
| Phone 360 × 740 | [Before](p431-before-360.png) | [After](p431-after-360.png) |

Baseline at `9162c897` as PROCMGR (synthetic `procVendorsSeed` data: projects Tower V (one site) and Tower W (nothing bought), cement and steel, two vendors (Ambuja Traders and Birla Dealers); an approved cement order of 2,000 bags (₹4,00,000) to Ambuja; five cement rate observations (₹390 to ₹410) and an MRP run with 100 bags still to buy; a final inspection in draft and a stage inspection passed and sent; a planned shipment of 100 bags and one in transit; Ambuja prequalified (cement, WEST, 80%) and on the approved list, and Birla's prequalification in draft with three sections scored; a safety score of 90 for last quarter, with Ambuja's scorecard computed). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a result recorded with no check on the date or on the punch points that a pass with punch points needs; sending for the release note not asked; withdraw and cancel through a browser prompt; a failed print swallowed; the punch points and history without row headers and in raw ISO text; the list's search lost on Back.

## Hooks and services traced

- `GET /proc/inspections` (ListReport `proc.inspections`, now `address`).
- `POST /proc/inspections`, `GET|PATCH|DELETE /proc/inspections/:id`, `POST /proc/inspections/:id/{result,submit,withdraw,amend,cancel}`.
- `GET /proc/inspections/:id/history`, `GET /proc/inspections/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/act` (release, return, reject).

## Changes (no role or business effect)

- The list's search, sort and page in the address; the inspection kept on Back.
- `checkInspection` (the order, the call date, lengths) and `checkInspResult` (the date not after today, punch points needed for a pass with punch points); in `in-error`, linked to each control.
- Sending for the release note asked first; withdrawing and cancelling say why in a panel; the decision through `Decide` with “Release” as its label and a reason needed to return or reject; one action at a time.
- Punch points and history with row headers, “Read on … at …”, history in India time, no punch points said; prints through `procFile`.

## Acceptance checks (`e2e/w08-proc-vendors.spec.js`, FR-271)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The search kept on Back | QCE | on | Same search and rows after opening the inspection | Pass |
| A pass with punch points, none named, the date tomorrow | QCE | on | Both said, focus to the punch points, nothing sent | Pass |
| Punch points recorded | QCE | on | Two rows with row headers | Pass |
| Send asked first | QCE | on | Cancel keeps DRAFT, the question names the inspection; accepted, SUBMITTED | Pass |
| A return without a reason | QCE (second) | on | “at least 5 characters” said, nothing sent; release recorded, history in India time | Pass |
| A new call with nothing chosen | QCE | on | “choose the order” said, nothing sent | Pass |
| Restricted role | BD | on | No access, names `proc.inspection.view` | Pass |
| Three sizes | QCE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): an inspection result and its release note, the dispatch clearance (CP-PROC-07), the prequalification score (the weighted mean of the scored sections), the approved vendor list, the scorecard and its rating, the ranking, the rate benchmark and outliers, the exposure and every dashboard figure stay the server's; a duplicate or a retry is never sent twice (one action at a time, the server's own duplicate rules); a list, report or dashboard shows one project or category at a time and nothing of another. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 929), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-vendors-checks.test.js` (inspection, result, shipment, dispatch, tracking, prequalification, scorecard period, input and action, response, survey, correction, index and pasted lines, every key worded in English and Hindi): 8 passed; the full unit suite: 2,201 tests, 2,184 passed, 17 skipped, 0 failed;
- E2E `w08-proc-vendors` (FR-271 to FR-280): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-xpd`, `proc-vnd`, `proc-rti`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first; the suspension reason is given on the page);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `63381efe` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P432.
