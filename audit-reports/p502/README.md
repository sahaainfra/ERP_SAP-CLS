# P502 Fuel Reports

The registered route is `/plant/fuel-reports`, permission `plant.fuel.report`, menu: yes (Plant), flag `ff.plant.p1704`. Floorplan Report. Source `src/client/modules/plant/FuelReportsPage.jsx`.

Roles: The plant supervisor, the project manager and the plant manager read the reports (costs to those who may see them); the storekeeper and the site engineer may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p502-before-1280.png) | [After](p502-after-1280.png) |
| Tablet 768 × 1024 | [Before](p502-before-768.png) | [After](p502-after-768.png) |
| Phone 360 × 740 | [Before](p502-before-360.png) | [After](p502-after-360.png) |

Baseline at `943f5b0e` as PLANTMGR (synthetic `plantOpsSeed` data on top of `fleetSeed`: projects M and N with a site each; excavators EX1 (deployed on site M) and EX2 (available); diesel tank DT1 (5,000 l) holding 2,250 l by the book after a pump receipt of 500 l at ₹92 four days ago (bill HP/2211) and issues of 100 l and 150 l; open anomalies FA/…/1 (above the norm, high, 30 l) and FA/…/2 (tank variance, medium, 45 l); a critical plan of EX1 every 250 h due at 1,250 h with the meter at 1,225 h and a 30-day class plan; a breakdown of EX1 closed by an approved job card (4 h down, ₹25,000) and a draft breakdown job card of EX2; an approved hire-out agreement of EX1 (₹1,000 an hour, 100 h guaranteed, 18 % GST) with a draft bill, and a draft agreement of EX2; telematics of EX1 (500 → 506 engine hours against 8 logged)). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab, period and project were lost on reload and Back; the scope and the unit were not said; the tables had no total row; a period longer than the server reports on was only refused by the server; inline styles; no read time.

## Hooks and services traced

- `GET /plant/fuel/reconciliation` (up to 92 days) and `GET /plant/fuel/consumption` (up to 400 days, grouped by machine, class or project).
- The fuel records of a machine (the drill), the CSV export.

## Changes (no role or business effect)

- Tab, period, grouping, project and the machine opened are kept in the address.
- The scope (period, project, grouping) and litres are said above each table with the read time; each table ends with the server's totals.
- A period not real, in the wrong order or too long (92 or 400 days) is said at its field and nothing is asked.
- Litres an hour show a dash with the reason when there are no working hours, never a division by zero.
- Export and print of the same scope; filters wrap on a phone.

## Acceptance checks (`e2e/w08-ops-plant.spec.js`, FR-342)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reconciliation | PLANTMGR | on | Scope, total row and read time | Pass |
| Project and tab | PLANTMGR | on | Kept in the address and after a reload | Pass |
| Consumption | PLANTMGR | on | Total row and basis said | Pass |
| Period of 200 days on the reconciliation | PLANTMGR | on | “up to 92 days” said and linked | Pass |
| Restricted role | SE | on | No access, names `plant.fuel.report` | Pass |
| Three sizes | PLANTMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters only go forward (a meter, hours or litres below zero or not in 3 decimals is said before sending, and the server still refuses a meter going back); where there is nothing to divide by (no working hours, no failures, no calendar hours on site) a dash and the reason are shown, never a division by zero; a missing reading (no dip, no telematics, no rate) is said, never guessed; figures and totals are the server's; a change made meanwhile by someone else is refused by its row version and said; route parameters, labels, data shape and role access are unchanged.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 803 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (`plantOpsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-ops-checks.test.js` (tank and receipt, periods, explanation, plan, job card, work closed, spares, warranty, agreement, bill): 8 passed; the full unit suite: 2,264 tests: 2,247 passed, 0 failed, 17 skipped by design (the test catalogue among them);
- E2E `w08-ops-plant` (FR-341 to FR-350): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-fuel`, `plant-maint`, `plant-hire` and `plant-fleet`: 4 passed; visual baselines for the ten routes refreshed with `a0-visual` and compared again: 3 passed.

Commit: `bf127ee5` (pages), `ef714251`, `e77828c3` (checks and tests), `7a4da1c8` (captures and baselines). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P503.
