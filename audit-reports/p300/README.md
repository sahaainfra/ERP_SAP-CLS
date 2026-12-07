# P300 Material Requirement Explosion

The registered route is `/est/mto-explosion`, permission `est.takeoff.view`, menu: yes, flag `ff.est.p0902`. Floorplan Report. Source `src/client/modules/est/MtoExplosionPage.jsx`.

Roles: The quantity surveyor and the planners read the materials a take-off needs, with wastage.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p300-before-1280.png) | [After](p300-after-1280.png) |
| Tablet 768 × 1024 | [Before](p300-before-768.png) | [After](p300-after-768.png) |
| Phone 360 × 740 | [Before](p300-before-360.png) | [After](p300-after-360.png) |

Baseline at `d46db47b` as QS. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the lines that could not be exploded below the table and without saying no quantity was assumed for them; no read time; the table not a labelled region; no link to the delta or the lists.

## Hooks and services traced

- `GET /est/takeoffs/:id/explosion`, `GET /est/bbs/:id/explosion`.

## Changes (no role or business effect)

- Stored (released) or worked out live said first; read in India time; the lines not exploded flagged first, saying no quantity is assumed; the table a labelled scroll region with its caption; the sheet, its delta and the lists linked by right; 44 px targets.

## Acceptance checks (`e2e/est-mto-pages.spec.js`, FR-140)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | QS | on | Cement 2.357 MT, sand 2.548 CUM (golden); rows equal to the server's | Pass |
| Stored or live | QS | on | Released: kept for estimation; the draft: worked out now, cement equal to the server's | Pass |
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
