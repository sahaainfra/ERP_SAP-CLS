# P342 RFI

The registered route is `/engg/rfi`, permission `engg.rfi.view`, menu: no (opened from the register and the dashboard), flag `ff.engg.p1102`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow)). Source `src/client/modules/engg/RfiPage.jsx`.

Roles: The site engineer edits and sends the RFI; design answers it; the construction manager closes it; the quantity surveyor reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p342-before-1280.png) | [After](p342-after-1280.png) |
| Tablet 768 × 1024 | [Before](p342-before-768.png) | [After](p342-after-768.png) |
| Phone 360 × 740 | [Before](p342-before-360.png) | [After](p342-after-360.png) |

Baseline at `854b34ce` as SE (synthetic `enggDocsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: reasons for rework, withdrawing, cancelling and amending asked in a browser prompt; sending, closing and deleting not asked; a short question or response, a cost with commas and part days sent to be refused; Save greyed out without saying why; the tab lost on reload; routing times not in India time; no read time; the cost impact without Indian grouping.

## Hooks and services traced

- `GET /engg/rfis/:id`, `PATCH /engg/rfis/:id` (with `rowVersion`), `POST /engg/rfis/:id/submit|withdraw|cancel|close|rework|amend`, `POST /engg/rfis/:id/respond`, `DELETE /engg/rfis/:id`, `GET /engg/rfis/:id/history`.
- Approval of the issue through the workflow inbox (`issueWorkflowId`); print through `fetchEnggFile`.

## Changes (no role or business effect)

- The tab in the address; read in India time with Refresh (`rfi-asof`); routing in India time.
- The question checked (`checkRfi`: a subject of 3 to 200, a question of 10 to 4000, a date) in a summary linked to the field (`rfi-edit-error`), values kept; a change by another person refused with the values kept.
- The response checked (`checkRfiAnswer`: at least 5 characters, rupees with at most 2 decimals, whole days 0 to 3650) (`rfi-ans-error`); Save never greyed out; the cost impact shown in Indian grouping.
- Sending, closing and deleting asked first with the subject; rework, withdrawing, cancelling and amending ask why on the page (`rfi-reason`); amending opens the new RFI; print says it is working; 44 px targets.

## Acceptance checks (`e2e/engg-docs-pages.spec.js`, FR-182)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu | SE | on | Reached by link; read in India time | Pass |
| Tab in the address | SE | on | Routing kept on reload, in India time | Pass |
| Short subject and question | SE | on | Both said, linked to Subject; values kept; nothing sent | Pass |
| Send and delete asked | SE | on | Dismissed: nothing sent (subject named) | Pass |
| Cancel asks why | SE | on | Too short said; nothing sent | Pass |
| Changed by another person | SE | on | Refused; subject kept | Pass |
| Bad response, cost, days | DESIGN | on | Three said, linked to the response; cost kept; nothing sent | Pass |
| Good response | DESIGN | on | Recorded; cost in Indian grouping | Pass |
| Reader | QS | on | Shown; no edit | Pass |
| Restricted role | BD | on | No access, names `engg.rfi.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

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
