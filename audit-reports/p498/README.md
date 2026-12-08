# P498 Fuel Issue

The registered route is `/plant/fuel-issue`, permission `plant.issue.create`, menu: yes (Plant), flag `ff.plant.p1704`. Floorplan Form (phone first). Source `src/client/modules/plant/FuelIssuePage.jsx`.

Roles: The storekeeper (fuel attendant) issues fuel on the phone and sends it; the project manager may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p498-before-1280.png) | [After](p498-after-1280.png) |
| Tablet 768 × 1024 | [Before](p498-before-768.png) | [After](p498-after-768.png) |
| Phone 360 × 740 | [Before](p498-before-360.png) | [After](p498-after-360.png) |

Baseline at `eb4856e6` as SK (synthetic `fleetSeed` data: projects M and N with a site each; an excavator class; excavator EX1 deployed on site M (allocation arrived 5 days ago at meter 1,200) and EX2 available; work authorisations for 3 and 2 days ago; logs of 3 days ago (1,200 → 1,208, verified), 2 days ago (1,208 → 1,216, waiting, clean) and yesterday (1,216 → 1,225, no work authorisation, flagged and explained); for EX2 a draft allocation AL/000002 to site N in 5 to 20 days at ₹12,000 and an approved one in 25 to 40 days to site M; diesel tank DT1 (5,000 l, 2,000 l opening 10 days ago); fuel issues of 100 l at meter 1,210 (verified) and 150 l at meter 1,222 (waiting); photographs filed through the server's own file routes). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the server refused the issue one rule at a time; a meter going back and litres beyond the machine's tank or the tank's stock were found only after saving; sending was not asked and the photograph was checked by the server only; without a signal the request simply failed.

## Hooks and services traced

- `GET /plant/issues/options` (tanks with book litres, machines with capacity and last meter).
- `POST /plant/issues`, `PATCH /plant/issues/{id}` (with the row version), `POST /plant/issues/{id}/files`, `POST /plant/issues/{id}/submit`.

## Changes (no role or business effect)

- Saving never greyed out; checked first (`checkFuelIssue`): tank and machine, a time that has come, a meter that never goes back (an unchanged meter needs its reason), litres within the machine's tank and the tank's stock; linked to each field with values kept.
- Sending checks the meter and pump photograph and who received the fuel (`checkFuelSend`) and is asked; without a signal it says so; a change by someone else is said.
- The consumption against the norm is the server's; with nothing to divide by the page says so.

## Acceptance checks (`e2e/w08-fleet-plant.spec.js`, FR-338)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Untouched issue saved | SK | on | Tank and machine said, no request | Pass |
| Last meter | SK | on | 1,222 carried | Pass |
| Meter going back, 450 l beyond the machine's tank | SK | on | Both said and linked; who received it kept | Pass |
| Unchanged meter | SK | on | Reason asked, no request | Pass |
| Saved | SK | on | Consumption 15 shown | Pass |
| Send without the photograph | SK | on | Said, no request | Pass |
| Changed by someone else | SK | on | Said; 125 l kept, also on reload | Pass |
| Restricted role | PM | on | No access, names `plant.issue.create` | Pass |
| Three sizes | SK | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters, hours, litres and consumption stay the server's and the page checks its figures against the server's totals; an allocation, a log and a fuel issue are verified before they count; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 822 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `fleetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-fleet-checks.test.js` (machine and dates, mobilisation, arrival, demobilisation, transfer, period, log and hours within the shift, sending a log, breakdown, fuel issue, sending an issue, dip): 13 passed; the full unit suite: 2,256 tests: 2,238 passed, 1 failed in the test catalogue (nine in ten tests must name a plan part; the new test files had none), fixed in `0ccdc4b4` with the catalogue test re-run (30 passed with the two check suites), 17 skipped by design;
- E2E `w08-fleet-plant` (FR-331 to FR-340): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-log`, `plant-fuel` and `field-p16603`: 7 passed, 4 skipped (phone-only); visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `dc994240` (pages), `a927c229`, `0ccdc4b4` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P499.
