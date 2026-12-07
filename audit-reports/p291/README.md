# P291 Import Client BOQ

The registered route is `/est/import`, permission `est.estimate.import`, menu: yes (Estimation), flag `ff.est.p0901`. Floorplan Form. Source `src/client/modules/est/ImportBoqPage.jsx`.

Roles: The estimation manager pastes the client's bill of quantities into a draft estimate as unpriced items.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p291-before-1280.png) | [After](p291-after-1280.png) |
| Tablet 768 × 1024 | [Before](p291-before-768.png) | [After](p291-after-768.png) |
| Phone 360 × 740 | [Before](p291-before-360.png) | [After](p291-after-360.png) |

Baseline at `d46db47b` as EST. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the estimate chosen lost on reload; the buttons simply disabled with no word on what was missing; the server's problems in a list apart from the form; adding (and replacing every item) with no question; a check or add could be pressed twice; no read time; the Import Center link shown whatever the right.

## Hooks and services traced

- `GET /est/estimates?filter[status]=DRAFT`, `GET /est/estimates/:id`.
- `POST /est/estimates/:id/boq` (check, then commit, with `replace` and the version).
- `useLongFormDraft` (PACK-09, the paste kept as a draft), unchanged.

## Changes (no role or business effect)

- The estimate in the address (`id`); what is missing (the estimate, the rows) said in a summary (`imp-error`) linked to the field before anything is sent; the server's problems in the same summary, the paste kept; a changed paste asks for a new check.
- Adding asks first with the count and the estimate, replacing says how many items go; one check or add at a time; the estimate read in India time; no draft said, with New estimate to those who may; the Import Center link by `xl.import.use`; the preview a labelled scroll region; 44 px targets.

## Acceptance checks (`e2e/est-mto-pages.spec.js`, FR-131)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | EST | on | Estimate read in India time | Pass |
| Nothing pasted | EST | on | Said and linked to the field; nothing sent | Pass |
| An item number twice | EST | on | The server's problem in the summary; the paste kept; Add stays off | Pass |
| Add asks | EST | on | Dismissed: nothing sent; accepted: 2 items on the server (A.1, A.2) | Pass |
| Address state | EST | on | The estimate kept on reload | Pass |
| Restricted role | QS | on | No access, names `est.estimate.import` | Pass |
| Three sizes | EST | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server’s own routes, rules unchanged): formulas, revisions, units and rounding are the server’s (the take-off measure, the IS 2502 cut length with bend deductions 45° 1d, 90° 2d, 135° 3d, the unit weight d × d / 162 rounded down to 3 places, the wastage of the bill of resources); the figures shown while typing equal the golden outputs (`tests/fixtures/bbs.golden.json`, QS review pending, D-872 and D-873 open: the stirrup’s hook bends and laps); lines that cannot be exploded are flagged and no quantity is assumed; maker and checker kept apart (the quantity surveyor prepares, the design lead releases); own rights only; India time.

Other checks (same run for P291–P300):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (regenerated, up to date), route and navigation checks, flag catalogue, i18n coverage (`--check`: Hindi 100 %, Telugu 22.8 %, ratchet held; Telugu present for every new text of these pages), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `estSeed`) and the secret scan pass;
- unit tests `tests/est-cls-mto-checks.test.js` (sheet header, take-off lines, bar marks, the pair of versions, and the live bending figures of every shape and diameter against the golden file) with `bbs-golden`, `estimate`, `mto` and the bd checks: 17 passed;
- E2E `est-mto-pages` (FR-131 to FR-140): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `est-mto-pages`, `mto`, `estimate`, `bd-award-pages`, `bd-tender-pages`, `bd-pages`, `award` and `i18n`: 50 passed, 0 failed, 40 skipped (page specs on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/est-seed.js` `estSeed` (two estimation managers, a quantity surveyor, the design lead; cement, sand, steel and the M25 work item with its bill of resources; a project; an estimate with two built-up items and its version 2, an empty draft; the take-off of the golden case released and its R1 for drawing revision B; the BBS of the golden case released and a draft without lines).
- Regression spec updated: `e2e/mto.spec.js` (the new revision asked on the page instead of two prompts).

Commit: `d90e086a`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P301 onwards.
