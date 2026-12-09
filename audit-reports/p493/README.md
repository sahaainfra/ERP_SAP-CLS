# P493 Equipment Availability Gantt

The registered route is `/plant/gantt`, permission `plant.allocation.view`, menu: yes (Plant), flag `ff.plant.p1702`. Floorplan Analytical list. Source `src/client/modules/plant/GanttPage.jsx`.

Roles: The plant manager moves draft allocations; the project manager reads the calendar; the storekeeper may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p493-before-1280.png) | [After](p493-after-1280.png) |
| Tablet 768 × 1024 | [Before](p493-before-768.png) | [After](p493-after-768.png) |
| Phone 360 × 740 | [Before](p493-before-360.png) | [After](p493-after-360.png) |

Baseline at `eb4856e6` as PLANTMGR (synthetic `fleetSeed` data: projects M and N with a site each; an excavator class; excavator EX1 deployed on site M (allocation arrived 5 days ago at meter 1,200) and EX2 available; work authorisations for 3 and 2 days ago; logs of 3 days ago (1,200 → 1,208, verified), 2 days ago (1,208 → 1,216, waiting, clean) and yesterday (1,216 → 1,225, no work authorisation, flagged and explained); for EX2 a draft allocation AL/000002 to site N in 5 to 20 days at ₹12,000 and an approved one in 25 to 40 days to site M; diesel tank DT1 (5,000 l, 2,000 l opening 10 days ago); fuel issues of 100 l at meter 1,210 (verified) and 150 l at meter 1,222 (waiting); photographs filed through the server's own file routes). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the period, project, class and zoom were lost on reload and Back; a period out of order was sent to the server; bars were only draggable with a mouse, under 44 px and coloured without a legend in words; a move refused by the server left the bar where it was dropped; no list of allocations, no read time.

## Hooks and services traced

- `GET /plant/gantt?from=&to=&projectId=&classItemId=`.
- `PATCH /plant/allocations/{id}/dates` (with the row version).
- The CSV export and the print.

## Changes (no role or business effect)

- The period, project, class and zoom in the address; the period checked first (`checkPeriod`), nothing asked until it is right; “Read on … at …”.
- Bars 44 px high, coloured with the paired status tokens (contrast checked by axe) and a legend in words; a draft bar moves with the arrow keys and Enter opens it.
- A table of the period's allocations with “a day earlier” and “a day later” buttons; each move can be undone; after every move the calendar is read again, so a refused (stale) move is said and the bar returns.

## Acceptance checks (`e2e/w08-fleet-plant.spec.js`, FR-333)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Period out of order | PLANTMGR | on | Said, no request | Pass |
| Zoom and period | PLANTMGR | on | Kept in the address and on reload | Pass |
| A day later | PLANTMGR | on | Moved on the server; said | Pass |
| Undo | PLANTMGR | on | Moved back | Pass |
| Arrow key on the bar | PLANTMGR | on | Moved | Pass |
| Changed by someone else | PLANTMGR | on | Refused, said; date unchanged | Pass |
| Export | PLANTMGR | on | “file ready” | Pass |
| Restricted role | SK | on | No access, names `plant.allocation.view` | Pass |
| Three sizes | PLANTMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters, hours, litres and consumption stay the server's and the page checks its figures against the server's totals; an allocation, a log and a fuel issue are verified before they count; a record is made once; a change made meanwhile by someone else is refused by its row version and said; route parameters, data shape and role access are unchanged. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 822 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new `fleetSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-fleet-checks.test.js` (machine and dates, mobilisation, arrival, demobilisation, transfer, period, log and hours within the shift, sending a log, breakdown, fuel issue, sending an issue, dip): 13 passed; the full unit suite: 2,256 tests: 2,238 passed, 1 failed in the test catalogue (nine in ten tests must name a plan part; the new test files had none), fixed in `0ccdc4b4` with the catalogue test re-run (30 passed with the two check suites), 17 skipped by design;
- E2E `w08-fleet-plant` (FR-331 to FR-340): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-alloc`, `plant-log`, `plant-fuel` and `field-p16603`: 7 passed, 4 skipped (phone-only); visual baselines for the ten routes refreshed with `a0-visual` and checked with `ui-v3`.

Commit: `dc994240` (pages), `a927c229`, `0ccdc4b4` (checks, tests and fixes). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P494.
