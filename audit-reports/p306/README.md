# P306 Project from Award

The registered route is `/proj/from-award`, permission `proj.project.create`, menu: yes (Projects), flag `ff.proj.p1002`. Floorplan Form (audit: Migrated). Source `src/client/modules/proj/FromAwardPage.jsx`.

Roles: Project controls turns an awarded tender into a project with its commercial baseline pack, copying the BOQ, the basis and the assumptions of the approved estimate.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p306-before-1280.png) | [After](p306-after-1280.png) |
| Tablet 768 × 1024 | [Before](p306-before-768.png) | [After](p306-after-768.png) |
| Phone 360 × 740 | [Before](p306-before-360.png) | [After](p306-after-360.png) |

Baseline at `584280a2` as PCMGR (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: Create simply disabled with no word on why; half-filled key clauses silently dropped; creating sent at the first press; no read time.

## Hooks and services traced

- `GET /proj/award-preview?tenderId=`.
- `POST /proj/projects/from-award` (opens the new pack).

## Changes (no role or business effect)

- The code (2), name (3), contract terms, first site position and radius, and each key clause (title and summary, or neither) checked before sending in a summary linked to the field (`fa-error`), the values kept; the server's problems (a code in use) in the same summary.
- Creating asked first with the code, the tender and the BOQ lines copied; read in India time (`fa-asof`); the list, packs and wizard linked; clause rows with labelled remove buttons; 44 px targets.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-146)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PCMGR | on | Preview read in India time; 9,72,00,000.00 | Pass |
| Short code and half a clause | PCMGR | on | Two problems, linked; values kept; nothing sent | Pass |
| Create asks | PCMGR | on | Names the code and 3 BOQ lines; dismissed: nothing sent | Pass |
| Created | PCMGR | on | One request; the DRAFT pack opens | Pass |
| Restricted role | PM | on | No access, names `proj.project.create` | Pass |
| Three sizes | PCMGR | on | No overflow, 44 px, no axe | Pass |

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
