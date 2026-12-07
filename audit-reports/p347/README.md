# P347 Engineering Progress

The registered route is `/engg/progress`, permission `engg.deliverable.view`, menu: yes (Engineering), flag `ff.engg.p1104`. Floorplan Analytical report (audit: Migrated). Source `src/client/modules/engg/ProgressPage.jsx`.

Roles: Planning and the project manager follow weighted engineering progress, the S-curve, overdue milestones, holds, comments and vendor documents; the quantity surveyor reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p347-before-1280.png) | [After](p347-after-1280.png) |
| Tablet 768 × 1024 | [Before](p347-before-768.png) | [After](p347-after-768.png) |
| Phone 360 × 740 | [Before](p347-before-360.png) | [After](p347-after-360.png) |

Baseline at `854b34ce` as PLAN (synthetic `enggDocsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no read time; the project lost on reload; the S-curve only a picture, told apart by colour alone; tiles not links; inline styles.

## Hooks and services traced

- `GET /engg/engineering-progress?projectId=`, `GET /engg/project-options`.

## Changes (no role or business effect)

- The project in the address; read in India time with Refresh (`prog-asof`).
- Tiles are whole 44 px links to the deliverable register or the vendor documents for the project, with the server's figure (`data-value`).
- The S-curve scales with its key, the actual line dashed, and its figures as a table (`scurve-table`); disciplines a labelled region; overdue milestones and holds link to the deliverable.

## Acceptance checks (`e2e/engg-docs-pages.spec.js`, FR-187)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PLAN | on | Tiles equal the server's; one hold; PIP-001 overdue | Pass |
| Project in the address | PLAN | on | Kept on reload and on Back | Pass |
| S-curve as a table | PLAN | on | Rows shown | Pass |
| Tile link | PLAN | on | Opens the register for the project | Pass |
| Reader | QS | on | Tiles shown | Pass |
| Restricted role | BD | on | No access, names `engg.deliverable.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-ENGG (all through the server's own routes, rules unchanged): drawing revisions keep their supersedes links and approval trail; RFI, submittal and deliverable approvals stay in the workflow inbox; a rejected (code C or D) submittal must be revised and resubmitted as a new revision, the earlier kept; a superseded or cancelled record is not offered for action; download and print stay accessible; no IFC model or native DWG processing is inferred (files are shown as stored). Edits are sent with the version read; maker and checker kept apart; India time.

Other checks (same run for P341–P350):
- eslint, the typecheck, the design-literal ratchet (1 009 lengths, unchanged), the page audit (unchanged: 459 migrated, 221 partly, 76 exceptions), route and navigation checks, flag catalogue, i18n coverage (`--check`, ratchet held; Hindi and Telugu given for the 38 new texts), hard-coded text (unchanged), E2E isolation (0 shared writers; the audit recognises `enggDocsSeed`) and the secret scan pass;
- unit tests `tests/engg-docs-cls-checks.test.js` (RFIs and responses, submittals, responses and resubmissions, deliverables, comments and holds, vendor documents): 5 passed. In the full unit run, `tests/design-token-usage.test.js` found that the P324 risk heat map's danger cells used an undefined token (`--erp-color-status-danger-*`); they now use the error-status token, and the test passes. Full unit run: 2 129 tests, 2 111 passed, 17 skipped (PostgreSQL not available), 1 failed (that token test, before the fix);
- E2E `engg-docs-pages` (FR-181 to FR-190): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself). The RFI register, opened directly, lacked the shared 44 px rules for its links and list chips; it now loads them;
- E2E regression: `rfi`, `submittal`, `epc`, `engg` and `proj-engg-pages`: 18 passed on desktop; on mobile, the same plus `a11y`: 15 passed (10 skipped by design);
- the visual baselines of the ten routes and `/proj/risk-dashboard` (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/engg-docs-seed.js` `enggDocsSeed` on top of `projEnggSeed`, adding a QC manager and a planner; a draft RFI "Chamfer at column C3"; the material submittal "OPC 53 grade cement" with the consultant; a draft method statement; deliverable STR-001 "Pier cap calculation" with IFR recorded, a comment on revision A and an open hold for vendor data; PIP-001 "Drainage layout" with IFR overdue; and a vendor document from Kirloskar Pumps on PO-2001, overdue.
- Regression specs updated: `e2e/epc.spec.js`, `e2e/submittal.spec.js` and `e2e/rfi.spec.js` (sending asked first; the response summaries; impact in Indian grouping).

Commit: `e81608ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P351 onwards.
