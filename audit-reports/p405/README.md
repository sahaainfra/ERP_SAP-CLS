# P405 Productivity Norms

The registered route is `/site/productivity-norms`, permission `site.productivity.view`, menu: yes (Site), flag `ff.site.p1406`. Floorplan List report. Source `src/client/modules/site/ProductivityNormsPage.jsx`.

Roles: Planning and project controls enter norms or load them from the BOQ (maker); the project manager approves (checker); others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p405-before-1280.png) | [After](p405-after-1280.png) |
| Tablet 768 × 1024 | [Before](p405-before-768.png) | [After](p405-after-768.png) |
| Phone 360 × 740 | [Before](p405-before-360.png) | [After](p405-after-360.png) |

Baseline at `f7af75a5` as SE (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the norm form sent with no checks and its error one line; withdraw and cancel through a browser prompt; send not asked; loading from the BOQ not asked; approve buttons sized by inline styles; the history raw ISO text without row headers; the list's state lost on reload.

## Hooks and services traced

- `GET /site/productivity/norms` (ListReport `site.prod_norms`, now `address`).
- `GET /site/productivity/projects`, `GET /site/productivity/options?projectId`.
- `GET|POST|PATCH|DELETE /site/productivity/norms/:id`, `POST …/{submit,withdraw,cancel}`, `GET …/history`.
- `POST /site/productivity/norms/refresh-boq`.
- `POST /workflow/tasks/:id/{approve,return,reject}`.

## Changes (no role or business effect)

- `checkNorm`: the project and activity (new), an output above 0 up to 10 000 000 with at most 3 decimals, the date, a note up to 500, in a summary linked to the field (`norm-error`).
- Sending, deleting, approving and loading from the BOQ asked first; withdrawing and cancelling in `ReasonPanel`; returning or rejecting needs a comment of 5 or more (`norm-decide-error`).
- “Read on … at …” (`norm-asof`), approval time and history in India time with row headers; the list in the address.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-245)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Load from the BOQ with no project | PLAN | on | “Choose the project”; cancelling the question sends nothing | Pass |
| An empty norm | PLAN | on | Project and output said, `aria-invalid` on the output, nothing sent | Pass |
| Send asked first | PLAN | on | Cancel keeps DRAFT; OK sends | Pass |
| Return with a short comment | PM | on | “5 characters” said | Pass |
| Approve asked first | PM | on | Cancel keeps SUBMITTED; OK approves; history in India time | Pass |
| Restricted role | BD | on | No access, names `site.productivity.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope; a closed period never changes, a correction is an amendment; the ledger row is never changed by an allocation. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P406.
