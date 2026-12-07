# P310 WBS Editor

The registered route is `/proj/wbs`, permission `proj.wbs.view`, menu: yes (Projects), flag `ff.proj.p1003`. Floorplan Form (audit: Migrated). Source `src/client/modules/proj/WbsPage.jsx`.

Roles: The planner and project controls build the work breakdown structure from a template or another project and keep it; the project manager baselines it; after the baseline, changes go through a change request. Engineers and others read it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p310-before-1280.png) | [After](p310-after-1280.png) |
| Tablet 768 × 1024 | [Before](p310-before-768.png) | [After](p310-after-768.png) |
| Phone 360 × 740 | [Before](p310-before-360.png) | [After](p310-after-360.png) |

Baseline at `584280a2` as PLAN (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a node without a name or with a weight above 100 refused by the server with the problems run together; balancing, deleting, applying a template and the baseline sent at the first press; the baseline simply disabled with no word on why; withdrawing or cancelling a change used a browser prompt and a dismissed prompt sent an empty reason; Excel and PDF failures silent; the tab lost on reload; versions as raw dates.

## Hooks and services traced

- `GET /proj/wbs?projectId=`, `POST|PATCH|DELETE /proj/wbs`, `/move`, `/activate|deactivate`, `/bulk`, `/template`, `/copy`, `/normalise`, `/baseline`.
- `GET /proj/wbs-versions`, `GET|POST /proj/wbs-changes`, `POST /proj/wbs-changes/:id/submit|withdraw|cancel`.
- `GET|PUT /proj/wbs-matrix`; `GET /proj/wbs/export?format=xlsx|pdf`.

## Changes (no role or business effect)

- The tab in the address; read in India time (`wbs-asof`); one action at a time; the baseline, deleting a node, balancing the weights, applying a template and sending a change asked first with what they touch; why the baseline is not yet possible said beside it.
- A node (a name; code up to 40; weight 0 to 100 with up to four decimals) and a change request (five characters of reason; each operation complete) checked before sending in summaries linked to the field (`wbs-node-error`, `change-error`), the values kept; withdrawing or cancelling a change asks why on the page (`change-reason-panel`).
- Excel and PDF saying they are working and what went wrong; the tree and the matrix labelled scroll regions; versions in India time; per-node buttons named for a screen reader; 44 px targets. The server checks every move and every weight.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-150)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PLAN | on | Read in India time; the template's nodes | Pass |
| A node without a name, weight 120 | PLAN | on | Said, linked to Name; 120 kept; nothing sent | Pass |
| Balance and delete ask | PLAN | on | Dismissed: nothing sent (the code named) | Pass |
| Excel | PLAN | on | Downloads an .xlsx file | Pass |
| Tab in the address | PLAN | on | Versions kept on reload | Pass |
| Read-only role | SE | on | Tree shown; no Add | Pass |
| Restricted role | BD | on | No access, names `proj.wbs.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server’s own routes, rules unchanged): figures, rounding, GST and the discount threshold are the server’s; the checks on the page mirror the server’s validators and only save a round trip; maker and checker kept apart (estimation prepares, the commercial manager and the director decide; project controls sends, estimation, the commercial manager and the project director sign off); a signed-off baseline stays immutable and is corrected only by a superseding pack; after the WBS baseline, changes go through a change request; own rights and project scope only; India time.

Other checks (same run for P301–P310):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (regenerated, up to date: 459 migrated, 221 partly, 76 exceptions; the four record pages stay partly by the audit's rule, their anchor tabs on ObjectPage being 166.6), route and navigation checks, flag catalogue, i18n coverage (`--check`: Hindi 100 %, Telugu 23.1 %, ratchet held; Hindi and Telugu present for every new text of these pages), hard-coded text (785, unchanged: the file helper's messages come from the catalogue), E2E isolation (0 shared writers; the audit recognises `estProjSeed`) and the secret scan pass;
- unit tests `tests/est-proj-cls-checks.test.js` (the discount, review, assumptions, clauses, from award, the wizard steps, milestones, amendments, moves, WBS nodes, change requests and the handover meeting) with `review`, `baseline`, `structure`, `project`, `estimate`, `est-cls-mto-checks`, `bd-cls-checks` and the i18n lint and words: 51 passed;
- E2E `est-proj-pages` (FR-141 to FR-150): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `est-proj-pages`, `review`, `project`, `baseline`, `structure`, `i18n`, `est-mto-pages` and `estimate`: 34 passed, 0 failed, 20 skipped (page specs on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/est-proj-seed.js` `estProjSeed` (estimation, the commercial manager, the director, a quantity surveyor, project controls, the project director, two project managers, a planner, a site engineer and a business developer; a client and a consultant; the estimate of the review recipe, bid price 23,70,620.00; two awarded tenders, the first a project with its signed-off baseline pack, the second left for Project from Award; a project in set-up sent for activation; two plain projects for the WBS, the first from the building template).
- Regression specs updated: `e2e/review.spec.js`, `e2e/project.spec.js`, `e2e/baseline.spec.js` and `e2e/structure.spec.js` (the new questions accepted; the wizard's Next now says what is missing instead of being disabled; the WBS tab kept in the address on reload).

Commit: `4f193d13`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P311 onwards.
