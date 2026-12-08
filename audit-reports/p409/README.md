# P409 Unallocated Costs

The registered route is `/site/control-unallocated`, permission `site.control.view`, menu: yes (Site), flag `ff.site.p1407`. Floorplan List report. Source `src/client/modules/site/ControlUnallocatedPage.jsx`.

Roles: The QS or project controls propose where a cost without a WBS node or cost code belongs (maker); the project manager approves (checker). The site engineer has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p409-before-1280.png) | [After](p409-after-1280.png) |
| Tablet 768 × 1024 | [Before](p409-before-768.png) | [After](p409-after-768.png) |
| Phone 360 × 740 | [Before](p409-before-360.png) | [After](p409-after-360.png) |

The list after: [1280](p409-list-1280.png), [768](p409-list-768.png), [360](p409-list-360.png).

Baseline at `f7af75a5` as PM (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a proposal sent without choosing what the cost came without, its error one line; sending and approving not asked; withdrawing through a browser prompt; decide buttons sized by inline styles; the history raw ISO text; no read time; the list's state lost on reload.

## Hooks and services traced

- `GET /site/control/unallocated` (ListReport `site.control_unallocated`, now `address`).
- `GET /site/control/unallocated/:id`, `…/options?projectId`, `…/:id/history`.
- `POST /site/control/unallocated/:id/submit`, `…/withdraw`.
- `POST /workflow/tasks/:id/{approve,return,reject}`.

## Changes (no role or business effect)

- `checkAlloc`: the WBS node and/or cost code the cost came without, a note up to 500, in a summary linked to the field (`alloc-error`).
- Sending and approving asked first, naming the cost and amount; withdrawing in `ReasonPanel`; returning or rejecting needs a comment of 5 or more.
- “Read on … at …” (`alloc-asof`), history in India time with row headers; the list in the address; links at 44 px.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-249)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| A proposal with nothing chosen | QS | on | “Choose the WBS node” on the field; nothing sent | Pass |
| Send asked first | QS | on | Cancel sends nothing; OK sends (SUBMITTED) | Pass |
| Withdraw with a short reason | QS | on | Said in the panel; a full reason withdraws | Pass |
| Approve asked first | PM | on | Cancel keeps SUBMITTED; OK allocates; history in India time | Pass |
| Restricted roles | SE, BD | on | No access, names `site.control.view` | Pass |
| Three sizes | QS | on | No overflow, 44 px, no axe (list and record) | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P410.
