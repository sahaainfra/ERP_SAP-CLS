# P509 Hire Comparison

The registered route is `/plant/hire-comparison`, permission `plant.hire.report`, menu: yes (Plant), flag `ff.plant.p1706`. Floorplan Report. Source `src/client/modules/plant/HireComparisonPage.jsx`.

Roles: The plant manager reads it with costs (those who may see hire rates); the site engineer may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p509-before-1280.png) | [After](p509-after-1280.png) |
| Tablet 768 × 1024 | [Before](p509-before-768.png) | [After](p509-after-768.png) |
| Phone 360 × 740 | [Before](p509-before-360.png) | [After](p509-after-360.png) |

Baseline at `943f5b0e` as PLANTMGR (synthetic `plantOpsSeed` data on top of `fleetSeed`: projects M and N with a site each; excavators EX1 (deployed on site M) and EX2 (available); diesel tank DT1 (5,000 l) holding 2,250 l by the book after a pump receipt of 500 l at ₹92 four days ago (bill HP/2211) and issues of 100 l and 150 l; open anomalies FA/…/1 (above the norm, high, 30 l) and FA/…/2 (tank variance, medium, 45 l); a critical plan of EX1 every 250 h due at 1,250 h with the meter at 1,225 h and a 30-day class plan; a breakdown of EX1 closed by an approved job card (4 h down, ₹25,000) and a draft breakdown job card of EX2; an approved hire-out agreement of EX1 (₹1,000 an hour, 100 h guaranteed, 18 % GST) with a draft bill, and a draft agreement of EX2; telematics of EX1 (500 → 506 engine hours against 8 logged)). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the period was lost on reload and Back; the parts of each cost an hour were not shown; there was no total row; a period over 800 days was only refused by the server; no read time; the export was offered to roles the server refuses.

## Hooks and services traced

- `GET /plant/hire/comparison?from=&to=` (180 days by default, up to 800).
- The CSV export (`kind=comparison`, with `plant.hire_agreement.export`).

## Changes (no role or business effect)

- The period is kept in the address; a period not real, in the wrong order or over 800 days is said at its field and nothing is asked.
- The scope (period, working life of an owned machine) and “₹ an hour” are said with the read time.
- Each class shows hire bills, hire hours and cost, owned machines, owned hours, owning share, fuel and maintenance beside the two rates; the table ends with a total row whose rates are worked from the totals, and a dash when there are no hours.
- Costs only to those who may see rates; the export only to those who may export.

## Acceptance checks (`e2e/w08-ops-plant.spec.js`, FR-349)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Report | PLANTMGR | on | Scope, rows, total row, basis and read time | Pass |
| Period | PLANTMGR | on | Kept in the address and after a reload | Pass |
| Period of 900 days | PLANTMGR | on | “up to 800 days” said | Pass |
| Restricted role | SE | on | No access, names `plant.hire.report` | Pass |
| Three sizes | PLANTMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters only go forward (a meter, hours or litres below zero or not in 3 decimals is said before sending, and the server still refuses a meter going back); where there is nothing to divide by (no working hours, no failures, no calendar hours on site) a dash and the reason are shown, never a division by zero; a missing reading (no dip, no telematics, no rate) is said, never guessed; figures and totals are the server's; a change made meanwhile by someone else is refused by its row version and said; route parameters, labels, data shape and role access are unchanged.

Recorded for the module owner (newly evidenced, not built):
- the export of the comparison needs `plant.hire_agreement.export`, not `plant.hire.report`; the button is now shown only to those who hold it.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 803 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (`plantOpsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-ops-checks.test.js` (tank and receipt, periods, explanation, plan, job card, work closed, spares, warranty, agreement, bill): 8 passed; the full unit suite: 2,264 tests: 2,247 passed, 0 failed, 17 skipped by design (the test catalogue among them);
- E2E `w08-ops-plant` (FR-341 to FR-350): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-fuel`, `plant-maint`, `plant-hire` and `plant-fleet`: 4 passed; visual baselines for the ten routes refreshed with `a0-visual` and compared again: 3 passed.

Commit: `bf127ee5` (pages), `ef714251`, `e77828c3` (checks and tests), `7a4da1c8` (captures and baselines). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P510.
