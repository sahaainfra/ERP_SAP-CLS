# P503 Fuel Anomalies

The registered route is `/plant/fuel-anomalies`, permission `plant.fuel.report`, menu: yes (Plant), flag `ff.plant.p1704`. Floorplan List report. Source `src/client/modules/plant/FuelAnomaliesPage.jsx`.

Roles: The plant supervisor explains an anomaly; the plant manager confirms a loss or accepts an explanation; the project manager reads; the storekeeper and the site engineer may not open it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p503-before-1280.png) | [After](p503-after-1280.png) |
| Tablet 768 × 1024 | [Before](p503-before-768.png) | [After](p503-after-768.png) |
| Phone 360 × 740 | [Before](p503-before-360.png) | [After](p503-after-360.png) |

Baseline at `943f5b0e` as PLANTMGR (synthetic `plantOpsSeed` data on top of `fleetSeed`: projects M and N with a site each; excavators EX1 (deployed on site M) and EX2 (available); diesel tank DT1 (5,000 l) holding 2,250 l by the book after a pump receipt of 500 l at ₹92 four days ago (bill HP/2211) and issues of 100 l and 150 l; open anomalies FA/…/1 (above the norm, high, 30 l) and FA/…/2 (tank variance, medium, 45 l); a critical plan of EX1 every 250 h due at 1,250 h with the meter at 1,225 h and a 30-day class plan; a breakdown of EX1 closed by an approved job card (4 h down, ₹25,000) and a draft breakdown job card of EX2; an approved hire-out agreement of EX1 (₹1,000 an hour, 100 h guaranteed, 18 % GST) with a draft bill, and a draft agreement of EX2; telematics of EX1 (500 → 506 engine hours against 8 logged)). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list lost its filters on Back; there were no counts of what is open or waiting; an explanation was not checked before sending (15 characters for “other”); confirming a loss used a browser prompt for its reason; the evidence was raw keys; inline styles.

## Hooks and services traced

- The list service `plant.fuel_anomalies` with `filter[status]`.
- `GET /plant/fuel/anomalies/{id}`, `POST …/explain`, `POST …/confirm` with the reason, and the decision on the workflow task.

## Changes (no role or business effect)

- Open, waiting and high-severity counts first; open and waiting open the list filtered (`?filter[status]=`); the list keeps search, filters, sort and page on Back.
- An explanation needs a reason and 5 characters (15 for “other”): said first, values kept, then asked (`checkExplain`).
- Confirming a loss asks the reason on the page; the decision is the shared `Decide` (accept, return, reject with a comment).
- The evidence as labelled facts; history in IST; read time.

## Acceptance checks (`e2e/w08-ops-plant.spec.js`, FR-343)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts | PMSUP | on | 2 open, 1 high; open opens the filtered list | Pass |
| List | PMSUP | on | Search kept on Back | Pass |
| Explain as “other” in 9 characters | PMSUP | on | Said, value kept, nothing sent | Pass |
| Explain asked | PMSUP | on | No sends nothing; yes sent and said | Pass |
| Confirm a loss | PLANTMGR | on | Reason asked on the page; said | Pass |
| Restricted role | SE | on | No access, names `plant.fuel.report` | Pass |
| Three sizes | PMSUP | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLANT (all through the server's own routes, rules unchanged): meters only go forward (a meter, hours or litres below zero or not in 3 decimals is said before sending, and the server still refuses a meter going back); where there is nothing to divide by (no working hours, no failures, no calendar hours on site) a dash and the reason are shown, never a division by zero; a missing reading (no dip, no telematics, no rate) is said, never guessed; figures and totals are the server's; a change made meanwhile by someone else is refused by its row version and said; route parameters, labels, data shape and role access are unchanged.

Recorded for the module owner (newly evidenced, not built):
- the server offers `can.withdraw` on an anomaly sent for a decision, but the page has no withdraw action (recorded for the module owner, not built);
- the list service leaves the detected date blank in the list rows (a list mapping of the server, out of scope here).

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 803 lengths), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (`plantOpsSeed` registered), typecheck, eslint: all pass;
- unit tests `tests/w08-plant-ops-checks.test.js` (tank and receipt, periods, explanation, plan, job card, work closed, spares, warranty, agreement, bill): 8 passed; the full unit suite: 2,264 tests: 2,247 passed, 0 failed, 17 skipped by design (the test catalogue among them);
- E2E `w08-ops-plant` (FR-341 to FR-350): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `plant-fuel`, `plant-maint`, `plant-hire` and `plant-fleet`: 4 passed; visual baselines for the ten routes refreshed with `a0-visual` and compared again: 3 passed.

Commit: `bf127ee5` (pages), `ef714251`, `e77828c3` (checks and tests), `7a4da1c8` (captures and baselines). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P504.
