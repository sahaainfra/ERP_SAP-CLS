# P435 Vendor Scorecards

The registered route is `/proc/vendor-scorecards`, permission `proc.vendor_score.view`, menu: yes (Procurement), flag `ff.proc.p1508`. Floorplan Overview. Source `src/client/modules/proc/VendorScorecardsPage.jsx`.

Roles: The procurement manager computes scorecards, raises actions and proposes suspensions; quality and safety officers enter their scores; vendors' responses are recorded by procurement; BD may not see them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p435-before-1280.png) | [After](p435-after-1280.png) |
| Tablet 768 × 1024 | [Before](p435-before-768.png) | [After](p435-after-768.png) |
| Phone 360 × 740 | [Before](p435-before-360.png) | [After](p435-after-360.png) |

Baseline at `9162c897` as PROCMGR (synthetic `procVendorsSeed` data: projects Tower V (one site) and Tower W (nothing bought), cement and steel, two vendors (Ambuja Traders and Birla Dealers); an approved cement order of 2,000 bags (₹4,00,000) to Ambuja; five cement rate observations (₹390 to ₹410) and an MRP run with 100 bags still to buy; a final inspection in draft and a stage inspection passed and sent; a planned shipment of 100 bags and one in transit; Ambuja prequalified (cement, WEST, 80%) and on the approved list, and Birla's prequalification in draft with three sections scored; a safety score of 90 for last quarter, with Ambuja's scorecard computed). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a metric not measured shown as zero; the trend chart grew without bound; the selected period lost on reload; a suspension proposed through `window.prompt`; a period, an input above 100 and an action without a due date checked only by the server; the tiles not reconciled with the table.

## Hooks and services traced

- `GET /proc/vendor-scorecards` (ListReport `proc.vendor_scorecards`, now `address`), `GET /proc/vendor-scorecards/partner/:id`.
- `POST /proc/vendor-scorecards/compute`, `POST /proc/vendor-scorecards/inputs`, `POST /proc/vendor-actions`, `POST /proc/vendor-actions/:id/{respond,close}`.
- `POST /proc/avl-suspensions` (the proposal).

## Changes (no role or business effect)

- The vendor and the period in the address; history always shown with the period as the row header.
- `checkScorePeriod`, `checkScoreInput` (0 to 100) and `checkVendorAction` (a title and a due date); in `vs-error`.
- Tiles of the total, rating, periods and open actions match the table, whose foot repeats the total and the weights (100); a metric not measured is said in words.
- The suspension's reason on the page, then the draft opened and sent when asked; responding and closing an action asked through the panel or first.

## Acceptance checks (`e2e/w08-proc-vendors.spec.js`, FR-275)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tiles and table | PROCMGR | on | Total equals the foot, 6 metrics, 5 not measured, weights 100 | Pass |
| A bad period | PROCMGR | on | “period” said, nothing sent | Pass |
| An action without a due date | PROCMGR | on | Said, nothing sent; with a date, one open action | Pass |
| A safety score of 101 | HSEO | on | “0 to 100” said | Pass |
| A suspension proposed | PROCMGR | on | Reason on the page, DRAFT; sending asked, SUBMITTED | Pass |
| Restricted role | BD | on | No access, names `proc.vendor_score.view` | Pass |
| Three sizes | PROCMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): an inspection result and its release note, the dispatch clearance (CP-PROC-07), the prequalification score (the weighted mean of the scored sections), the approved vendor list, the scorecard and its rating, the ranking, the rate benchmark and outliers, the exposure and every dashboard figure stay the server's; a duplicate or a retry is never sent twice (one action at a time, the server's own duplicate rules); a list, report or dashboard shows one project or category at a time and nothing of another. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 929), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-vendors-checks.test.js` (inspection, result, shipment, dispatch, tracking, prequalification, scorecard period, input and action, response, survey, correction, index and pasted lines, every key worded in English and Hindi): 8 passed; the full unit suite: 2,201 tests, 2,184 passed, 17 skipped, 0 failed;
- E2E `w08-proc-vendors` (FR-271 to FR-280): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-xpd`, `proc-vnd`, `proc-rti`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first; the suspension reason is given on the page);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `63381efe` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P436.
