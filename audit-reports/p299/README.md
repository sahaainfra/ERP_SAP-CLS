# P299 Revision Delta Report

The registered route is `/est/mto-delta`, permission `est.takeoff.view`, menu: yes, flag `ff.est.p0902`. Floorplan Report. Source `src/client/modules/est/MtoDeltaPage.jsx`.

Roles: The quantity surveyor and the estimators read what a new drawing revision changed.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p299-before-1280.png) | [After](p299-after-1280.png) |
| Tablet 768 × 1024 | [Before](p299-before-768.png) | [After](p299-after-768.png) |
| Phone 360 × 740 | [Before](p299-before-360.png) | [After](p299-after-360.png) |

Baseline at `d46db47b` as QS. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the scope (by BOQ item or by bar mark, against which release) not said; a change marked by the highlight first; the weights by diameter without their unit; no read time; no link to the explosion or the summary.

## Hooks and services traced

- `GET /est/takeoffs/:id/delta`, `GET /est/bbs/:id/delta`.

## Changes (no role or business effect)

- What is compared said first (revision and drawing revision against which, or the first release); the scope in words; read in India time; each change in words as well as the highlight; kilograms named on the weights by diameter; "no change" said; labelled scroll regions with captions; the sheet, the explosion or summary, and the lists linked by right; 44 px targets.

## Acceptance checks (`e2e/est-mto-pages.spec.js`, FR-139)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | QS | on | B.1 changed +1.35; counts equal to the server's | Pass |
| Scope | QS | on | Drawing revision B; against the previous release; the first release said | Pass |
| Restricted role | EMP | on | No access | Pass |
| Three sizes | QS | on | No overflow, 44 px, no axe | Pass |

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
