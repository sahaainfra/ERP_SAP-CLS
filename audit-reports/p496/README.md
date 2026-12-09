# P496 Log Verification

The registered route is `/plant/log-verification`, permission `plant.log.approve`, menu: yes (Plant), flag `ff.plant.p1703`. Floorplan Worklist. Source `src/client/modules/plant/LogVerificationPage.jsx`.

Roles: The verifying supervisor approves, returns or rejects logs, clean ones together; the storekeeper may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p496-before-1280.png) | [After](p496-after-1280.png) |
| Tablet 768 × 1024 | [Before](p496-before-768.png) | [After](p496-after-768.png) |
| Phone 360 × 740 | [Before](p496-before-360.png) | [After](p496-after-360.png) |

Baseline at `eb4856e6` as PMSUP (synthetic `fleetSeed` data: projects M and N with a site each; an excavator class; excavator EX1 deployed on site M (allocation arrived 5 days ago at meter 1,200) and EX2 available; work authorisations for 3 and 2 days ago; logs of 3 days ago (1,200 → 1,208, verified), 2 days ago (1,208 → 1,216, waiting, clean) and yesterday (1,216 → 1,225, no work authorisation, flagged and explained); for EX2 a draft allocation AL/000002 to site N in 5 to 20 days at ₹12,000 and an approved one in 25 to 40 days to site M; diesel tank DT1 (5,000 l, 2,000 l opening 10 days ago); fuel issues of 100 l at meter 1,210 (verified) and 150 l at meter 1,222 (waiting); photographs filed through the server's own file routes). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the view and sort were lost on reload and Back; flagged logs were mixed with clean ones; bulk approval was not asked and a failure part-way said nothing about which logs; return and reject used a browser prompt; no counts or read time.

## Hooks and services traced

- `GET /plant/logs/worklist`.
- `POST /plant/logs/{id}/{approve|return|reject}` with the row version.

## Changes (no role or business effect)

- The view (all, flagged, clean) and the sort in the address; flagged logs first; counts of waiting, flagged and clean; “Read on … at …”.
- Only clean logs can be picked; bulk approval with nothing picked says so; it is asked first and decides each log in turn, saying by number which did not go (decided elsewhere meanwhile).
- Return and reject ask the reason on the page.

## Acceptance checks (`e2e/w08-fleet-plant.spec.js`, FR-336)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Order | PMSUP | on | Flagged first | Pass |
| Clean view | PMSUP | on | Kept in the address and on reload; one log | Pass |
| Bulk with nothing picked | PMSUP | on | Said | Pass |
| Bulk, answered no | PMSUP | on | Nothing sent; still picked | Pass |
| Decided elsewhere | PMSUP | on | The bulk approval names LG/000002 | Pass |
| Return a flagged log | PMSUP | on | Reason on the page; RETURNED | Pass |
| Restricted role | SK | on | No access, names `plant.log.approve` | Pass |
| Three sizes | PMSUP | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters, hours, litres and consumption stay the server's and the page checks its figures against the server's totals; an allocation, a log and a fuel issue are verified before they count; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 822 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `fleetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-fleet-checks.test.js` (machine and dates, mobilisation, arrival, demobilisation, transfer, period, log and hours within the shift, sending a log, breakdown, fuel issue, sending an issue, dip): 13 passed; the full unit suite: 2,256 tests: 2,238 passed, 1 failed in the test catalogue (nine in ten tests must name a plan part; the new test files had none), fixed in `0ccdc4b4` with the catalogue test re-run (30 passed with the two check suites), 17 skipped by design;
- E2E `w08-fleet-plant` (FR-331 to FR-340): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-log`, `plant-fuel` and `field-p16603`: 7 passed, 4 skipped (phone-only); visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `dc994240` (pages), `a927c229`, `0ccdc4b4` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P497.
