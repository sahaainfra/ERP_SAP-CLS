# P301 Estimate Review

The registered route is `/est/review`, permission `est.review.view`, menu: yes (Estimation), flag `ff.est.p0903`. Floorplan Report (record view, audit: Migrated (partly), anchor tabs of ObjectPage to follow, 166.6). Source `src/client/modules/est/ReviewPage.jsx`.

Roles: The commercial manager reviews a submitted estimate on the panel (checklist, sensitivity, unbalanced items, assumptions) and approves or returns it; the director decides next. Estimation and the quantity surveyor read it, the quantity surveyor without costs.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p301-before-1280.png) | [After](p301-after-1280.png) |
| Tablet 768 × 1024 | [Before](p301-before-768.png) | [After](p301-after-768.png) |
| Phone 360 × 740 | [Before](p301-before-360.png) | [After](p301-after-360.png) |

Baseline at `584280a2` as EST (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; a note or a return sent with no word on what was missing (the server answered); the approval and the return sent at the first press; the assumptions saved without the row version, so two people overwrote each other; history times as raw UTC strings; the Save note button under the Messages dock at 1280; links to the estimate shown whatever the right.

## Hooks and services traced

- `GET /est/estimates/:id/review`, `GET /est/estimates/:id/sensitivity?pct=`.
- `POST /est/estimates/:id/reviews` (verdict APPROVE, RETURN or NOTE).
- `PUT /est/estimates/:id/assumptions` (now with `version`).
- `GET /est/estimates/:id/priced-boq?format=html` (print).

## Changes (no role or business effect)

- The tab in the address (`tab`); the panel read in India time with Refresh (`rev-asof`); one action at a time, each saying it is working.
- A note or a return without five characters of comments, an approval without every checklist item, and an assumption under three characters said in a summary linked to the field (`rev-check-error`, `asm-error`), the values kept; the approval and the return asked first with the estimate named.
- The assumptions sent with the estimate's row version (a stale copy now gets the server's conflict instead of overwriting); history in India time; tables as labelled scroll regions with captions; the list, the estimate and the bid price linked by right; the masking said in words for those without costs; 44 px targets.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-141)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | COMMGR | on | Read in India time; the bid price the server's 23,70,620.00 | Pass |
| A note without words | COMMGR | on | Said, linked to Comments; nothing sent | Pass |
| Approve asks | COMMGR | on | Dismissed: nothing sent, comments kept; accepted: approved | Pass |
| Tab in the address | COMMGR | on | Reviews kept on reload; times in India time | Pass |
| Masked role | QS | on | No margin; masking said | Pass |
| Restricted role | PM | on | No access, names `est.review.view` | Pass |
| Three sizes | COMMGR | on | No overflow, 44 px, no axe | Pass |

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
