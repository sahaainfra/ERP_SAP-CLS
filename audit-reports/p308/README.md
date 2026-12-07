# P308 Commercial Baseline Pack

The registered route is `/proj/baseline-pack`, permission `proj.baseline_pack.view`, menu: no (opened from the packs list), flag `ff.proj.p1002`. Floorplan Form (record view, audit: Migrated (partly), 166.6). Source `src/client/modules/proj/BaselinePackPage.jsx`.

Roles: The frozen commercial baseline of a project: project controls edits and sends it; estimation, the commercial manager and the project director sign it off; the project manager records the handover meeting; those who may correct it start a superseding pack.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p308-before-1280.png) | [After](p308-after-1280.png) |
| Tablet 768 × 1024 | [Before](p308-before-768.png) | [After](p308-after-768.png) |
| Phone 360 × 740 | [Before](p308-before-360.png) | [After](p308-after-360.png) |

Baseline at `584280a2` as PD (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: correcting, withdrawing and cancelling used a browser prompt; sending, refreshing from the estimate and deleting sent at the first press; print, PDF and Excel failures silent; half-filled clauses silently dropped; a meeting without attendees refused by the server with the problems run together; sign-off and approvals as raw UTC strings; the tab lost on reload; the tender and estimate links shown whatever the right.

## Hooks and services traced

- `GET /proj/baseline-packs/:id`, `/history`, `/verify`, `/compare`; `PATCH|DELETE /proj/baseline-packs/:id`.
- `POST /proj/baseline-packs/:id/submit|refresh|amend|withdraw|cancel`.
- `POST /proj/baseline-packs/:id/meetings`, `DELETE /proj/handover-meetings/:id`; `GET /proj/baseline-packs/:id/document?format=html|pdf|xlsx`.

## Changes (no role or business effect)

- The tab in the address; read in India time (`pack-asof`); one action at a time; the reasons for correcting, withdrawing and cancelling asked on the page (`pack-reason`); sending (with the approver count), refreshing, deleting the pack and deleting a meeting asked first.
- Key clauses and the handover meeting (an attendee; each action with title, owner and date) checked before sending in summaries linked to the field (`pack-clauses-error`, `meeting-error`), the values kept.
- Print, PDF and Excel saying they are working and what went wrong; sign-off, approvals and changes in India time; the commercials and BOQ labelled scroll regions; the tender by `bd.tender.view` and the estimate by `est.estimate.view`; 44 px targets. A signed-off pack stays immutable.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-148)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Signed-off pack | PD | on | Read and signed in India time | Pass |
| Correct asks why | PD | on | Too short said, not sent; Close closes | Pass |
| Tab in the address | PD | on | Approvals kept on reload | Pass |
| Half a clause | PCMGR | on | Said, linked to the title; nothing sent | Pass |
| Delete asks | PCMGR | on | Dismissed: nothing sent | Pass |
| Meeting without attendees | PM | on | Said, linked; nothing sent | Pass |
| Not in the menu | PM | on | Opened from the packs list | Pass |
| Restricted role | QS | on | No access, names `proj.baseline_pack.view` | Pass |
| Three sizes | PD | on | No overflow, 44 px, no axe | Pass |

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
