# P302 Bid Price Finalisation

The registered route is `/est/bid-price`, permission `est.review.view`, menu: yes (Estimation), flag `ff.est.p0903`. Floorplan Form (record view, audit: Migrated (partly), 166.6). Source `src/client/modules/est/BidPricePage.jsx`.

Roles: The estimator sets the discount with its reason and sends it to the director when it is above the threshold; the commercial manager and the director read it; the priced BOQ is exported in the client's format.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p302-before-1280.png) | [After](p302-after-1280.png) |
| Tablet 768 × 1024 | [Before](p302-before-768.png) | [After](p302-after-768.png) |
| Phone 360 × 740 | [Before](p302-before-360.png) | [After](p302-after-360.png) |

Baseline at `584280a2` as EST (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a discount above 100 or without its reason sent to the server to be refused; Send pressed with unsaved changes sent the old figures; withdrawing used a browser prompt and a dismissed prompt sent nothing useful; exports gave no sign of working or of failure; no read time; the read-only state not said.

## Hooks and services traced

- `GET /est/estimates/:id/bid-summary`.
- `PUT /est/estimates/:id/bid-summary` (with the version), `POST /est/estimates/:id/bid-summary/submit|withdraw`.
- `GET /est/estimates/:id/priced-boq?format=html|pdf|xlsx&words=`.

## Changes (no role or business effect)

- The discount (0 to 100, two decimals) and its reason (ten characters when above 0) checked before saving in a summary linked to the field (`bid-error`), the values kept; the live price the server's formula.
- Send to the director asked first and only once the changes are saved (`bid-unsaved` says why); withdrawing asks why on the page (`bid-withdraw-reason`), too short said and not sent.
- Read in India time; read-only and with-the-director states said; print, PDF and Excel each saying they are working and what went wrong; the estimate and the review linked by right; 44 px targets.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-142)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | EST | on | Read in India time; 23,70,620.00 | Pass |
| 120 % and a short reason | EST | on | Said, linked, kept; nothing sent | Pass |
| Live price | EST | on | 3 % off with GST: 22,99,501.40 | Pass |
| Send asks | EST | on | Dismissed: nothing sent; accepted: SUBMITTED | Pass |
| Withdraw asks why | EST | on | Too short said, not sent; with a reason: DRAFT | Pass |
| Read-only role | COMMGR | on | Read-only said; no Save | Pass |
| Restricted role | PM | on | No access, names `est.review.view` | Pass |
| Three sizes | EST | on | No overflow, 44 px, no axe | Pass |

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
