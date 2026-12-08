# P433 Prequalifications

The registered route is `/proc/prequalifications`, permission `proc.prequalification.view`, menu: yes (Procurement), flag `ff.proc.p1508`. Floorplan List report. Source `src/client/modules/proc/PrequalificationsPage.jsx`.

Roles: Procurement (PROCIC) evaluates vendors and sends the prequalification; the procurement manager and directors approve it; quality and finance read it; BD may not see it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p433-before-1280.png) | [After](p433-after-1280.png) |
| Tablet 768 × 1024 | [Before](p433-before-768.png) | [After](p433-after-768.png) |
| Phone 360 × 740 | [Before](p433-before-360.png) | [After](p433-after-360.png) |

Baseline at `9162c897` as PROCMGR (synthetic `procVendorsSeed` data: projects Tower V (one site) and Tower W (nothing bought), cement and steel, two vendors (Ambuja Traders and Birla Dealers); an approved cement order of 2,000 bags (₹4,00,000) to Ambuja; five cement rate observations (₹390 to ₹410) and an MRP run with 100 bags still to buy; a final inspection in draft and a stage inspection passed and sent; a planned shipment of 100 bags and one in transit; Ambuja prequalified (cement, WEST, 80%) and on the approved list, and Birla's prequalification in draft with three sections scored; a safety score of 90 for last quarter, with Ambuja's scorecard computed). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: sending with sections unscored or no validity checked only by the server; the weighted score preview computed differently from the server; sending not asked; withdraw, amend and cancel through a browser prompt; the answers without row headers and without a total of the weights; the form lost on Back after the server refused a second open prequalification.

## Hooks and services traced

- `GET /proc/prequalifications` (ListReport `proc.prequalifications`, now `address`).
- `GET /proc/prequalifications/options`, `POST /proc/prequalifications`, `GET|PATCH /proc/prequalifications/:id`, `POST /proc/prequalifications/:id/{submit,withdraw,amend,cancel}`.
- `GET /proc/prequalifications/:id/history`, `GET /proc/prequalifications/:id/print` (through `procFile`).
- `POST /workflow/tasks/:id/act`.

## Changes (no role or business effect)

- The list's search, sort and page in the address; the prequalification kept on Back.
- `checkPreq` (vendor, a category, regions, every section scored 0 to 100 and a validity after today to send, the visit report of a strategic vendor, lengths); in `pqn-error`, linked to each control.
- Sending asked first; withdrawing, re-evaluating and cancelling say why in a panel; the record refreshed after saving; the weighted score shown live with the server's formula.
- Answers with the section as the row header, the weights and the weighted score in the foot; the approved-list scope shown; “Read on … at …”.

## Acceptance checks (`e2e/w08-proc-vendors.spec.js`, FR-273)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The approved prequalification | PROCIC | on | Weights 100%, foot equals the score, WEST on the list | Pass |
| The search kept on Back | PROCIC | on | Same search and rows | Pass |
| Send with two sections unscored and no validity | PROCIC | on | Both said, nothing sent | Pass |
| Scores filled in, send asked first | PROCIC | on | Weighted 77%; cancel sends nothing; accepted, SUBMITTED at 77% | Pass |
| A withdrawal with a short reason | PROCIC | on | Refused on the page; with a reason, withdrawn | Pass |
| A second open one for the vendor | PROCIC | on | The server's refusal said, the regions typed kept | Pass |
| Restricted role | BD | on | No access, names `proc.prequalification.view` | Pass |
| Three sizes | PROCIC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): an inspection result and its release note, the dispatch clearance (CP-PROC-07), the prequalification score (the weighted mean of the scored sections), the approved vendor list, the scorecard and its rating, the ranking, the rate benchmark and outliers, the exposure and every dashboard figure stay the server's; a duplicate or a retry is never sent twice (one action at a time, the server's own duplicate rules); a list, report or dashboard shows one project or category at a time and nothing of another. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 929), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-vendors-checks.test.js` (inspection, result, shipment, dispatch, tracking, prequalification, scorecard period, input and action, response, survey, correction, index and pasted lines, every key worded in English and Hindi): 8 passed; the full unit suite: 2,201 tests, 2,184 passed, 17 skipped, 0 failed;
- E2E `w08-proc-vendors` (FR-271 to FR-280): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-xpd`, `proc-vnd`, `proc-rti`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first; the suspension reason is given on the page);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `63381efe` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P434.
