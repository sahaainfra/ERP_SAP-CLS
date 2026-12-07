# P304 Project

The registered route is `/proj/project`, permission `proj.project.view`, menu: no (opened from the portfolio), flag `ff.proj.p1001`. Floorplan Form (record view, audit: Migrated (partly), 166.6). Source `src/client/modules/proj/ProjectPage.jsx`.

Roles: The project file: details, sites, milestones, settings and lifecycle. Project controls edits and sends for activation; the project manager moves it through its lifecycle and keeps milestones; the project director and the director approve.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p304-before-1280.png) | [After](p304-after-1280.png) |
| Tablet 768 × 1024 | [Before](p304-before-768.png) | [After](p304-after-768.png) |
| Phone 360 × 740 | [Before](p304-before-360.png) | [After](p304-after-360.png) |

Baseline at `584280a2` as PCMGR (synthetic `estProjSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: withdraw, cancel and withdrawing a move used a browser prompt (an empty reason was sent when dismissed); delete, activation, moves and milestone actions sent at the first press; amendments and milestones refused by the server with no link to the field; print failures silent; the tab lost on reload; times as raw strings; the tender link shown whatever the right.

## Hooks and services traced

- `GET /proj/projects/:id`, `/history`; `PATCH /proj/projects/:id`; `DELETE /proj/projects/:id`.
- `POST /proj/projects/:id/transitions`, `/transitions/withdraw`; `POST /proj/projects/:id/:action` (activate, withdraw, cancel, amend).
- `POST /proj/projects/:id/milestones`, `PATCH|DELETE /proj/milestones/:id`; `GET /proj/projects/:id/print`.

## Changes (no role or business effect)

- The tab in the address; read in India time with Refresh (`proj-asof`); one action at a time; the reasons for withdrawing, cancelling and withdrawing a move asked on the page (`proj-reason`), too short said and not sent.
- Deleting, activating, moving (with or without approval) and achieving or removing a milestone asked first with the project or milestone named; the move checklist counted and its reason (ten characters under approval) said first; amendments (at least one term, within limits, five characters of reason) and milestones (code, name, date) said in summaries linked to the field, each showing the current value.
- Print saying it is working and what went wrong; times in India time; tables labelled; the tender by `bd.tender.view`; the WBS and the list linked; 44 px targets.

## Acceptance checks (`e2e/est-proj-pages.spec.js`, FR-144)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu, from the portfolio | PCMGR | on | Opened from its row; read in India time | Pass |
| Withdraw asks why | PCMGR | on | Too short said, not sent; with a reason: DRAFT | Pass |
| Tab in the address | PCMGR | on | Milestones kept on reload | Pass |
| Empty milestone | PCMGR | on | Said; nothing sent; then M1 added | Pass |
| Delete asks | PCMGR | on | Dismissed with the code named; nothing sent | Pass |
| Read-only role | PM | on | Opens; no Delete | Pass |
| Restricted role | EST | on | No access, names `proj.project.view` | Pass |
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
