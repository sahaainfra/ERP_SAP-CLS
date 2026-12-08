# P437 Rate Intelligence

The registered route is `/proc/rate-intelligence`, permission `proc.rate_intel.view`, menu: yes (Procurement), flag `ff.proc.p1509`. Floorplan List report. Source `src/client/modules/proc/RateIntelligencePage.jsx`.

Roles: Procurement and estimating read the benchmarks; the procurement manager corrects an observation; BD may not see it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p437-before-1280.png) | [After](p437-after-1280.png) |
| Tablet 768 × 1024 | [Before](p437-before-768.png) | [After](p437-after-768.png) |
| Phone 360 × 740 | [Before](p437-before-360.png) | [After](p437-after-360.png) |

Baseline at `9162c897` as PROCMGR (synthetic `procVendorsSeed` data: projects Tower V (one site) and Tower W (nothing bought), cement and steel, two vendors (Ambuja Traders and Birla Dealers); an approved cement order of 2,000 bags (₹4,00,000) to Ambuja; five cement rate observations (₹390 to ₹410) and an MRP run with 100 bags still to buy; a final inspection in draft and a stage inspection passed and sent; a planned shipment of 100 bags and one in transit; Ambuja prequalified (cement, WEST, 80%) and on the approved list, and Birla's prequalification in draft with three sections scored; a safety score of 90 for last quarter, with Ambuja's scorecard computed). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the region and item lost on reload; the tiles not reconciled with the items listed; a correction with no rate or a short reason sent to the server and not asked first; months in raw text.

## Hooks and services traced

- `GET /proc/rate-intelligence/dashboard?region=`, `GET /proc/rate-intelligence/series?itemId=&region=`.
- `GET /proc/rate-observations` (ListReport `proc.rate_observations`, now `address`), `GET /proc/rate-observations/:id`, `POST /proc/rate-observations/:id/correct`.

## Changes (no role or business effect)

- The region, item, observation and the history's search in the address.
- `checkCorrection` (a rate above zero with 2 decimals, a reason of 5 to 500); in `ri-obs-error`; the correction asked first.
- Tiles of the items, observations and outliers match the rows; months as row headers.

## Acceptance checks (`e2e/w08-proc-vendors.spec.js`, FR-277)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tiles and items | PROCMGR | on | Items equal the rows, benchmark ₹400 | Pass |
| An item and the history search | PROCMGR | on | In the address, kept on Back | Pass |
| A correction with no rate and a short reason | PROCMGR | on | Both said; cancel sends nothing; accepted, ₹398 landed | Pass |
| Restricted role | BD | on | No access, names `proc.rate_intel.view` | Pass |
| Three sizes | PROCMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): an inspection result and its release note, the dispatch clearance (CP-PROC-07), the prequalification score (the weighted mean of the scored sections), the approved vendor list, the scorecard and its rating, the ranking, the rate benchmark and outliers, the exposure and every dashboard figure stay the server's; a duplicate or a retry is never sent twice (one action at a time, the server's own duplicate rules); a list, report or dashboard shows one project or category at a time and nothing of another. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 929), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-vendors-checks.test.js` (inspection, result, shipment, dispatch, tracking, prequalification, scorecard period, input and action, response, survey, correction, index and pasted lines, every key worded in English and Hindi): 8 passed; the full unit suite: 2,201 tests, 2,184 passed, 17 skipped, 0 failed;
- E2E `w08-proc-vendors` (FR-271 to FR-280): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-xpd`, `proc-vnd`, `proc-rti`, `proc-ana` on desktop and mobile: all passed (they now accept the confirmations asked first; the suspension reason is given on the page);
- visual baselines of the ten routes refreshed (360 px: light, dark and high contrast).

Commit: `63381efe` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P438.
