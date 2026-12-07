# P305 Project Setup Wizard

The registered route is `/proj/wizard`, permission `proj.project.create`, menu: yes (Projects), flag `ff.proj.p1001`. Floorplan Form (audit: Migrated). Source `src/client/modules/proj/WizardPage.jsx`.

Roles: Project controls and the project director set up a project in seven steps (basics, contract, sites, team, numbering, settings, review) and send it for activation.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p305-before-1280.png) | [After](p305-after-1280.png) |
| Tablet 768 × 1024 | [Before](p305-before-768.png) | [After](p305-after-768.png) |
| Phone 360 × 740 | [Before](p305-before-360.png) | [After](p305-after-360.png) |

Baseline at `584280a2` as PCMGR (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: Next simply disabled with no word on what the step still needed; the draft restored silently with no way back; sending asked nothing; the server's problems not tied to their step.

## Hooks and services traced

- `GET /proj/project-options`, `GET /proj/project-prefill?tenderId=`.
- `POST /proj/projects` (draft or `submit: true`).
- `useLongFormDraft` (the wizard kept in this browser), unchanged.

## Changes (no role or business effect)

- Next always pressable: what the step still needs said in a summary linked to the field (`wiz-step-problems`), with the step named (Step n of 7); the review step lists the steps that still need something with Go to buttons.
- The restored draft said (`wiz-restored`) with Start again, asked first; sending asked first with the code and name; the server's field problems mapped to their step and field; 44 px targets.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-145)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PCMGR | on | Basics step | Pass |
| Next on an empty step | PCMGR | on | Said, linked to Code; nothing sent | Pass |
| Draft restored | PCMGR | on | Said on reload, values kept | Pass |
| Start again asks | PCMGR | on | Dismissed: kept; accepted: cleared; nothing sent | Pass |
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
