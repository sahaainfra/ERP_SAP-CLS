# P293 Resource Summary

The registered route is `/est/resources`, permission `est.estimate.view`, menu: yes, flag `ff.est.p0901`. Floorplan Overview page. Source `src/client/modules/est/ResourcesPage.jsx`.

Roles: The estimation team reads the cement, steel, labour and plant an estimate needs.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p293-before-1280.png) | [After](p293-after-1280.png) |
| Tablet 768 × 1024 | [Before](p293-before-768.png) | [After](p293-after-768.png) |
| Phone 360 × 740 | [Before](p293-before-360.png) | [After](p293-after-360.png) |

Baseline at `d46db47b` as EST. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the estimate and kind lost on reload; man-days without their unit; "no resources" and zero not told apart before the chart; no read time; the table not a labelled region.

## Hooks and services traced

- `GET /est/estimates?pageSize=100`.
- `GET /est/estimates/:id/resources?type=`.

## Changes (no role or business effect)

- The estimate and the kind in the address (`id`, `type`); the four headline figures first (phone too), each with its unit; read in India time; "no resources" said instead of an empty chart and table; what is summed said in words; the table a labelled scroll region with its caption; amounts only to those who see costs (unchanged).

## Acceptance checks (`e2e/est-mto-pages.spec.js`, FR-133)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | EST | on | Cement 40 MT, steel 10.2 MT, labour 50, plant 60 h; rows equal to the server's | Pass |
| Kind in the address | EST | on | Labour rows equal to the server's; kept on reload | Pass |
| No data | EST | on | The empty estimate says no resources; no table | Pass |
| Restricted role | EMP | on | No access | Pass |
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
