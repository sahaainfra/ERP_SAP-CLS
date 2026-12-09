# P500 Fuel Issues

The registered route is `/plant/fuel-issues`, permission `plant.issue.view`, menu: yes (Plant), flag `ff.plant.p1704`. Floorplan List and Object page. Source `src/client/modules/plant/FuelIssuesPage.jsx`.

Roles: The storekeeper reads and sends issues; the plant supervisor verifies; the plant manager amends a verified issue; the site engineer may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p500-before-1280.png) | [After](p500-after-1280.png) |
| Tablet 768 × 1024 | [Before](p500-before-768.png) | [After](p500-after-768.png) |
| Phone 360 × 740 | [Before](p500-before-360.png) | [After](p500-after-360.png) |

Baseline at `eb4856e6` as SK (synthetic `fleetSeed` data: projects M and N with a site each; an excavator class; excavator EX1 deployed on site M (allocation arrived 5 days ago at meter 1,200) and EX2 available; work authorisations for 3 and 2 days ago; logs of 3 days ago (1,200 → 1,208, verified), 2 days ago (1,208 → 1,216, waiting, clean) and yesterday (1,216 → 1,225, no work authorisation, flagged and explained); for EX2 a draft allocation AL/000002 to site N in 5 to 20 days at ₹12,000 and an approved one in 25 to 40 days to site M; diesel tank DT1 (5,000 l, 2,000 l opening 10 days ago); fuel issues of 100 l at meter 1,210 (verified) and 150 l at meter 1,222 (waiting); photographs filed through the server's own file routes). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list lost its place on Back; withdraw, cancel and amend used a browser prompt; a second decision was not said; the consumption showed a blank when there was nothing to divide by; no read time; history times were raw.

## Hooks and services traced

- The list service `plant.fuel_issues`; `GET /plant/issues/{id}` and its history.
- `POST /plant/issues/{id}/{submit|withdraw|cancel|amend|approve|return|reject}` with the row version.
- The CSV export and the print.

## Changes (no role or business effect)

- The list keeps search, sort and page on Back; related links; “Read on … at …”; history in IST.
- The consumption against the norm is the server's (12.5 l/h for the second issue), or says there is nothing to divide by.
- Submitting asked; withdraw, cancel and amend ask the reason on the page; a return or rejection needs a comment; a second decision refused by the server is said.

## Acceptance checks (`e2e/w08-fleet-plant.spec.js`, FR-340)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| List | SK | on | Search kept on Back | Pass |
| Consumption | PMSUP | on | 12.5 l/h; read time | Pass |
| Reject without a reason | PMSUP | on | Said on the page | Pass |
| Approve | PMSUP | on | Said | Pass |
| Second page approves | PMSUP | on | Refused and said | Pass |
| Amend a verified issue | PLANTMGR | on | Reason asked on the page; said | Pass |
| Restricted role | SE | on | No access, names `plant.issue.view` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters, hours, litres and consumption stay the server's and the page checks its figures against the server's totals; an allocation, a log and a fuel issue are verified before they count; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 822 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `fleetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-fleet-checks.test.js` (machine and dates, mobilisation, arrival, demobilisation, transfer, period, log and hours within the shift, sending a log, breakdown, fuel issue, sending an issue, dip): 13 passed; the full unit suite: 2,256 tests: 2,238 passed, 1 failed in the test catalogue (nine in ten tests must name a plan part; the new test files had none), fixed in `0ccdc4b4` with the catalogue test re-run (30 passed with the two check suites), 17 skipped by design;
- E2E `w08-fleet-plant` (FR-331 to FR-340): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-log`, `plant-fuel` and `field-p16603`: 7 passed, 4 skipped (phone-only); visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `dc994240` (pages), `a927c229`, `0ccdc4b4` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P501.
