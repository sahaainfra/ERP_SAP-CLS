# P401 Progress Period Close

The registered route is `/site/periods`, permission `site.period.view`, menu: yes (Site), flag `ff.site.p1405`. Floorplan List report. Source `src/client/modules/site/PeriodsPage.jsx`.

Roles: The planner or project controls (PLAN, PCMGR) prepare a weekly or monthly period with its adjustments and actual cost and send it; the project manager closes it; directors, managers, QS, audit read it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p401-before-1280.png) | [After](p401-after-1280.png) |
| Tablet 768 × 1024 | [Before](p401-before-768.png) | [After](p401-after-768.png) |
| Phone 360 × 740 | [Before](p401-before-360.png) | [After](p401-after-360.png) |

Baseline at `f7af75a5` as PM (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no client checks on the period form (the end, the cost, the adjustments only refused by the server, one line of error); withdraw, cancel and amend through a browser prompt; send and delete not asked or asked by `window.confirm` only; a failed print swallowed; times as raw ISO text; the history and adjustments without row headers; WBS indent and button sizes as inline styles; the list's search and page lost on reload.

## Hooks and services traced

- `GET /site/periods` (ListReport `site.periods`, now `address`).
- `GET /site/periods/options?projectId`.
- `GET|POST|PATCH|DELETE /site/periods/:id`, `POST /site/periods/:id/{submit,withdraw,cancel,amend}`.
- `GET /site/periods/:id/history`, `GET /site/periods/:id/print` (through `fetchSiteFile`).
- `POST /workflow/tasks/:id/{approve,return,reject}` (decide).

## Changes (no role or business effect)

- The list's search, sort and page in the address; the new period link as a primary 44 px link in a labelled navigation.
- `checkPeriod`: the end not before the start nor after today, at most 8 days for a week and 32 for a month, the cost of zero or more with 2 decimals, each adjustment's activity once, a quantity other than zero with at most 3 decimals and a reason of 5 to 1000; in a summary linked to each field (`per-error`), what was typed kept when the server refuses.
- Sending (from the form and the record), deleting and closing asked first; withdrawing, cancelling and amending say why in `ReasonPanel`; every action with a working label and never sent twice (`useAct`).
- The print through `fetchSiteFile`: a failure is said (`per-obj-error`).
- “Read on … at …” (`per-asof`), the closing and snapshot times and the history in India time; adjustments, snapshot and history with row headers in labelled regions; the WBS indent by class.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-241)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's closed period | PM | on | APPROVED, locked, snapshot rows with row headers, history in India time | Pass |
| Limited connectivity | PM | on | The print fails: “could not be reached” said | Pass |
| A period ending before its start | PLAN | on | “must not be before the start” on To, focus moves there from the summary, nothing sent | Pass |
| Send asked first | PLAN | on | Cancel keeps DRAFT and sends nothing; OK sends (SUBMITTED) | Pass |
| Withdraw with a short reason | PLAN | on | Said in the panel; a full reason withdraws | Pass |
| Restricted role | BD | on | No access, names `site.period.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P402.
