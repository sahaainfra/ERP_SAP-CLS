# P316 Import BOQ

The registered route is `/proj/boq-import`, permission `proj.boq.import`, menu: yes (Projects), flag `ff.proj.p1004`. Floorplan Form (wizard, audit: Migrated). Source `src/client/modules/proj/BoqImportPage.jsx`.

Roles: Quantity surveyors and estimation paste the client's BOQ, map its columns, check it and import it as a draft version.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p316-before-1280.png) | [After](p316-after-1280.png) |
| Tablet 768 × 1024 | [Before](p316-before-768.png) | [After](p316-after-768.png) |
| Phone 360 × 740 | [Before](p316-before-360.png) | [After](p316-after-360.png) |

Baseline at `2fe80cab` as QS (synthetic `projBoqSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: Next greyed out with no word on why; importing at the first press; the server's reply shown without its fields; checking and importing gave no sign of working besides a skeleton; tables not labelled.

## Hooks and services traced

- `GET /proj/boq-projects`, `POST /proj/versions/import/rows` (staged in chunks), `POST /proj/versions/import` (check, then `commit: true`).

## Changes (no role or business effect)

- The first step (the project, rows pasted, a name of up to 200) checked before going on in a summary linked to the field (`imp2-error`), the values kept; the missing columns said with a link to the mapping.
- Importing asked first with the rows, the total and what it makes; checking and importing saying they are working and sent once; the wrong rows listed with their row numbers and nothing made; the tables labelled regions; 44 px targets.

## Acceptance checks (`e2e/proj-boq-pages.spec.js`, FR-156)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | QS | on | First step | Pass |
| Next with nothing | QS | on | Two problems, linked; stays on step 1; nothing sent | Pass |
| Two wrong rows | QS | on | Listed with their numbers; Import unavailable | Pass |
| Import asks | QS | on | 2 rows, 6,54,000.00 named; dismissed: nothing made; accepted: a TENDER with 2 items | Pass |
| Restricted role | SE | on | No access, names `proj.boq.import` | Pass |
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
