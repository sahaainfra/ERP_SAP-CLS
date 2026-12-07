# P315 BOQ

The registered route is `/proj/version`, permission `proj.version.view`, menu: no (opened from the versions), flag `ff.proj.p1004`. Floorplan Form (record view, audit: Migrated (partly), anchor tabs of ObjectPage to follow, 166.6). Source `src/client/modules/proj/BoqVersionPage.jsx`.

Roles: One BOQ version as a grid: lines, quantities, rates, mapping and norms; the quantity surveyor edits a draft; estimation sends a contract for the freeze; QS, the commercial manager and the project manager approve; after the freeze only an approved change of mapping or norms.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p315-before-1280.png) | [After](p315-after-1280.png) |
| Tablet 768 × 1024 | [Before](p315-before-768.png) | [After](p315-after-768.png) |
| Phone 360 × 740 | [Before](p315-before-360.png) | [After](p315-after-360.png) |

Baseline at `2fe80cab` as QS (synthetic `projBoqSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a quantity changed and withdrawing or cancelling done through browser prompts (a dismissed prompt sent nothing and said nothing); freezing, deleting the version and deleting a line sent at the first press or behind a bare question; print, PDF and Excel failed silently; the tab lost on reload; frozen time and history as raw strings; a new line refused by the server with the reply run together.

## Hooks and services traced

- `GET /proj/versions/:id/lines`, `/history`, `/document?format=html|pdf|xlsx`; `DELETE /proj/versions/:id`; `POST /proj/versions/:id/submit|withdraw|cancel`.
- `POST /proj/versions/:id/lines`, `PATCH /proj/boq-lines/:id` (with `version`), `DELETE /proj/boq-lines/:id`.
- `GET /proj/boq-changes?versionId=`, `POST /proj/boq-changes/:id/withdraw`.

## Changes (no role or business effect)

- The tab in the address; read in India time with Refresh (`boq-asof`); one action at a time; the freeze in India time; history in India time.
- A quantity changed in its row (`boq-qty-form-*`), checked as a number and sent with the line's version; a new line (item code, description, unit, numbers) checked in a summary linked to the field (`bl-error`), the values kept.
- Sending for the freeze (items and unmapped named), deleting the version and deleting a line asked first; withdrawing and cancelling the version or a change ask why on the page (`boq-reason`, `boq-change-reason`); print, PDF and Excel saying they are working and what went wrong; the grid a labelled region with row headers; 44 px targets.

## Acceptance checks (`e2e/proj-boq-pages.spec.js`, FR-155)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu | QS | on | Read in India time; total 17,60,733.75, 4 items | Pass |
| Quantity as a word | QS | on | Said; nothing sent; 45: total 18,10,183.75 | Pass |
| Empty line | QS | on | Said, linked to Item code; values kept; nothing sent | Pass |
| Deletes ask | QS | on | Dismissed: nothing sent (code, BOQ number named) | Pass |
| Frozen contract | QS | on | Frozen in India time; no Add | Pass |
| Tab in the address | QS | on | Changes kept on reload | Pass |
| Change withdrawn | QS | on | Too short said, not sent; with a reason: sent once | Pass |
| Excel | QS | on | Downloads an .xlsx file | Pass |
| Project-scoped reader | SE | on | Quantities; no total, no Add | Pass |
| Restricted role | BD | on | No access, names `proj.version.view` | Pass |
| Three sizes | QS | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server’s own routes, rules unchanged): project role scope and the reader's masking (rates and contacts) are the server's; BOQ totals reconcile with the server's (the abstract, the version and the import show the same figure); a frozen BOQ stays immutable and its mapping or norms change only by an approved request; WBS identities, work packages and locations keep their codes; edits are sent with the version read; maker and checker kept apart (QS prepares, estimation sends, QS, the commercial manager and the project manager approve; team requests approved by the project manager and the project director); India time.

Other checks (same run for P311–P320):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (regenerated, unchanged: 459 migrated, 221 partly, 76 exceptions; P313 and P315 stay partly by the audit's rule, anchor tabs on ObjectPage being 166.6), route and navigation checks, flag catalogue, i18n coverage (`--check`, ratchet held; Hindi and Telugu given for every new text), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `projBoqSeed`) and the secret scan pass;
- unit tests `tests/proj-boq-cls-checks.test.js` (locations, work packages, new versions, lines and quantities, the import step, splits and norms, team requests, stakeholders and matrix lines) with `boq`, `boq-excel`, `structure` and `est-proj-cls-checks`: 25 passed;
- E2E `proj-boq-pages` (FR-151 to FR-160): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `proj-boq-pages`, `boq`, `structure`, `meetings` and `project`: 18 passed, 0 failed, 10 skipped (page specs on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes.
- Seed: `e2e/proj-boq-seed.js` `projBoqSeed` (two project managers, the project director, a planner, two quantity surveyors, estimation, the commercial manager, a site engineer, a business developer and a person not yet in the team; a road project with WBS 1 Earthwork and 2 Pavement; a building with a floor and a chainage of 0 to 5,000 m; work packages WP-EW and WP-PV; the client's BOQ imported as a tender of 17,60,733.75 with 1.01 and 1.02 mapped and a norm; the contract made from it and frozen; a team request waiting; two stakeholders and a matrix line).
- Regression spec updated: `e2e/boq.spec.js` (the import asked first; splits that do not add up said instead of Save greyed out; the norm given its unit).

Commit: `ccf2bef9`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P321 onwards.
