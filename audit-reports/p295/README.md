# P295 Take-off Sheet

The registered route is `/est/takeoff`, permission `est.takeoff.view`, menu: hidden (opened from the list), flag `ff.est.p0902`. Floorplan Form. Source `src/client/modules/est/TakeoffPage.jsx`.

Roles: The quantity surveyor measures a drawing revision line by line and sends it to the design lead, who releases it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p295-before-1280.png) | [After](p295-after-1280.png) |
| Tablet 768 × 1024 | [Before](p295-before-768.png) | [After](p295-after-768.png) |
| Phone 360 × 740 | [Before](p295-before-360.png) | [After](p295-after-360.png) |

Baseline at `d46db47b` as QS. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the header and lines sent unchecked; the server's refusals listed as raw keys (`lines.1.length`); sending, deleting and applying to an estimate with no question; withdraw, cancel and a new revision asked in `window.prompt` (two prompts for a revision); buttons could be pressed twice; the revision links under 44 px; no read time.

## Hooks and services traced

- `GET /est/takeoffs/:id`, `GET /est/takeoff-templates`, `POST /est/takeoffs`, `PUT /est/takeoffs/:id/lines`.
- `POST /est/takeoffs/:id/{submit,withdraw,cancel,revisions,amend,apply}`, `DELETE /est/takeoffs/:id`.
- `GET /est/estimates?filter[status]=DRAFT` (the estimate to feed).

## Changes (no role or business effect)

- `checkSheetHead` (a title of 3, the project, the drawing number, a revision of up to 20) and `checkTakeoffLines` (each line described, its template, the dimensions of the template from 0, deductions not above the measured quantity, a quantity as given and on a take-off its item, the unit) in a summary (`to-error`) naming the line and field ("Line 2 (B.1), Length"), linked to the cell; the server's refusals worded the same way; values kept.
- Sending (with the line count), deleting and applying ask first; withdraw and cancel ask their reason on the page; a new revision asks its drawing revision (and, released, why) on the page (`RevisePanel`); one action at a time; read time in India time; the estimates and schedules linked by right; revision links 44 px.

## Acceptance checks (`e2e/est-mto-pages.spec.js`, FR-135)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the list | QS | on | Not in the menu | Pass |
| Header checked first | QS | on | Short title, no drawing, no project: listed; nothing sent; values kept | Pass |
| Golden quantities | QS | on | 1.728 and 5.4 CUM, 7.128 by BOQ item (as e2e/mto.spec.js) | Pass |
| Lines checked first | QS | on | No description, no length, a deduction above the measured: listed by line; link focuses the cell; nothing sent; then saved once (7.128 on the server) | Pass |
| Send asks | QS | on | Dismissed: still DRAFT; accepted: SUBMITTED | Pass |
| Reason on the page | QS | on | Short reason refused; then withdrawn | Pass |
| Read-only role | DESIGN | on | Released revision: fields disabled, no save | Pass |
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
