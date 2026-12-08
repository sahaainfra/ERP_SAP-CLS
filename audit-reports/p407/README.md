# P407 Project Cost Control

The registered route is `/site/control`, permission `site.control.view`, menu: yes (Site), flag `ff.site.p1407`. Floorplan Report. Source `src/client/modules/site/ControlDashboardPage.jsx`.

Roles: Directors, finance, project controls, the project manager, audit and QS read the budget, committed, actual and earned figures; PCMGR and PM reconcile against the ledgers. The site engineer has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p407-before-1280.png) | [After](p407-after-1280.png) |
| Tablet 768 × 1024 | [Before](p407-before-768.png) | [After](p407-after-768.png) |
| Phone 360 × 740 | [Before](p407-before-360.png) | [After](p407-after-360.png) |

Baseline at `f7af75a5` as PM (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project, month and grouping held in page state; reconciling not asked first and without a working label, its error one line; the drill-down without row headers and the focus left behind; the last reconciliation as a raw date; no read time; the trend's values only in the chart.

## Hooks and services traced

- `GET /site/control/projects`.
- `GET /site/control/dashboard?projectId&period` (not asked while the month is wrong).
- `GET /site/control/drill?projectId&measure&wbsId|resourceType&period`.
- `POST /site/control/reconciliation/run`.

## Changes (no role or business effect)

- The project, month and grouping in the address.
- `checkMonth`: a month as YYYY-MM or none, said in a summary linked to the field (`ctl-period-error`) before asking.
- Reconciling asked first with a working label, its result as a note and any refusal in a summary.
- The drill-down takes the focus on its heading and gives it back to the figure that opened it; its rows with row headers; the totals in a footer.
- “Read on … at …” (`ctl-read`); the last reconciliation in India time; the trend's values in a table; unallocated with its unit; links at 44 px.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-247)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's figures | PM | on | Budget ₹10,00,000; rows with row headers | Pass |
| Address | PM | on | The grouping kept on reload | Pass |
| Drill-down | PM | on | Focus on its heading, rows with row headers; closing returns focus to the cell | Pass |
| Reconcile asked first | PM | on | Cancel sends nothing; OK reconciles, last run in India time | Pass |
| A wrong month | PM | on | “YYYY-MM” said; no request sent | Pass |
| Restricted roles | SE, BD | on | No access, names `site.control.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P408.
