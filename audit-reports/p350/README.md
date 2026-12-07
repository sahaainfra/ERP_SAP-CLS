# P350 VDR Tracker

The registered route is `/engg/vdr`, permission `engg.vdr_item.view`, menu: yes (Engineering), flag `ff.engg.p1104`. Floorplan List report (audit: Migrated). Source `src/client/modules/engg/VdrPage.jsx`.

Roles: Planning follows the documents vendors owe on each purchase order and registers new requirements; the project manager reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p350-before-1280.png) | [After](p350-after-1280.png) |
| Tablet 768 × 1024 | [Before](p350-before-768.png) | [After](p350-after-768.png) |
| Phone 360 × 740 | [Before](p350-before-360.png) | [After](p350-after-360.png) |

Baseline at `854b34ce` as PLAN (synthetic `enggDocsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no read time; the project lost on reload; a requirement without its purchase order or with a one-letter vendor sent to be refused; Create greyed out without saying why; the sharing box small; the tracker without row headers.

## Hooks and services traced

- `GET /engg/vdr-items/tracker?projectId=`, `GET /engg/vdr-items` (search, sort, page, `filter[...]`), `POST /engg/vdr-items`.

## Changes (no role or business effect)

- The project in the address (`writeParam`) with the list state; read in India time with Refresh (`vdr-asof`).
- A requirement checked (`checkVdr`: project, a purchase order of 1 to 80, a vendor of 2 to 160, a title of 3 to 200, a due date) in a summary linked to the field (`vdr-error`), values kept; Create sent once.
- The tracker a labelled region with purchase-order row headers and the server's overdue counts; the sharing box a labelled 44 px control; progress linked for the project.

## Acceptance checks (`e2e/engg-docs-pages.spec.js`, FR-190)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PLAN | on | PO-2001 one overdue, the server's | Pass |
| Project in the address | PLAN | on | Other project kept on reload; PO-2001 absent | Pass |
| No PO, vendor K, title GA | PLAN | on | Said, linked to the PO; vendor kept; nothing sent | Pass |
| Good requirement | PLAN | on | Created once; opened | Pass |
| Reader | PM | on | Tracker shown; no New | Pass |
| Restricted role | BD | on | No access, names `engg.vdr_item.view` | Pass |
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
