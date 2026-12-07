# P345 Submittal

The registered route is `/engg/submittal`, permission `engg.submittal.view`, menu: no (opened from the register and the schedule), flag `ff.engg.p1103`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow)). Source `src/client/modules/engg/SubmittalPage.jsx`.

Roles: Quality control prepares and sends the submittal; the QC manager records the consultant's code; the preparer resubmits; the quantity surveyor reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p345-before-1280.png) | [After](p345-after-1280.png) |
| Tablet 768 × 1024 | [Before](p345-before-768.png) | [After](p345-after-768.png) |
| Phone 360 × 740 | [Before](p345-before-360.png) | [After](p345-after-360.png) |

Baseline at `854b34ce` as QCMGR (synthetic `enggDocsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: reasons asked in a browser prompt; sending and deleting not asked; code B, C or D without comments and a short change note sent to be refused; the tab lost on reload; no read time.

## Hooks and services traced

- `GET /engg/submittals/:id`, `POST /engg/submittals/:id/submit|withdraw|cancel|amend|respond|resubmit`, `DELETE /engg/submittals/:id`, `GET /engg/submittals/:id/history`; files as `engg_submittal`.

## Changes (no role or business effect)

- The tab in the address; read in India time with Refresh (`sub-asof`).
- The response checked (`checkSubResponse`: comments for B, C and D) in a summary linked to the comments (`sub-resp-error`), the code kept; the resubmission checked (`checkResubmit`: a change note of at least 5) (`sub-re-error`).
- Sending and deleting asked first with the title; withdrawing, cancelling and amending ask why on the page (`sub-reason`).
- Revisions a labelled region with row headers and their comments; details as labelled pairs; 44 px targets. The approval trail and revisions stay the server's.

## Acceptance checks (`e2e/engg-docs-pages.spec.js`, FR-185)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu | QCMGR | on | WITH_CONSULTANT; read in India time | Pass |
| Code C without comments | QCMGR | on | Said, linked to the comments; code kept; nothing sent | Pass |
| Code C with comments | QCMGR | on | REVISE | Pass |
| Tab in the address | QCMGR | on | Revisions kept on reload | Pass |
| Short change note | QCE | on | Said; note kept; then revision 2 | Pass |
| Send and delete asked | QCE | on | Dismissed: nothing sent (title named) | Pass |
| Cancel asks why | QCE | on | Too short said; nothing sent | Pass |
| Reader | QS | on | Shown; no response form | Pass |
| Restricted role | BD | on | No access, names `engg.submittal.view` | Pass |
| Three sizes | QCMGR | on | No overflow, 44 px, no axe | Pass |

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
