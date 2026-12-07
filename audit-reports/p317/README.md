# P317 WBS and Location Mapping

The registered route is `/proj/boq-mapping`, permission `proj.version.view`, menu: no (opened from a version), flag `ff.proj.p1004`. Floorplan Form (audit: Migrated). Source `src/client/modules/proj/BoqMappingPage.jsx`.

Roles: The quantity surveyor maps BOQ items to WBS nodes and locations with splits of their quantity and keeps resource norms; on a frozen version the change is a request approved by a second QS and the project manager.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p317-before-1280.png) | [After](p317-after-1280.png) |
| Tablet 768 × 1024 | [Before](p317-before-768.png) | [After](p317-after-768.png) |
| Phone 360 × 740 | [Before](p317-before-360.png) | [After](p317-after-360.png) |

Baseline at `2fe80cab` as QS (synthetic `projBoqSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: Apply greyed out with no word on why and mapping several items at the first press; Save of splits greyed out when they did not add up, with no link; a norm without its unit sent and refused; the reason of a frozen change not checked; the reply run together; no read time.

## Hooks and services traced

- `GET /proj/versions/:id/lines`, `POST /proj/versions/:id/mapping/bulk`.
- `GET|PUT /proj/boq-lines/:id/mapping`, `GET|PUT /proj/boq-lines/:id/norms`, `POST /proj/boq-lines/:id/norms/from-analysis`.
- `POST /proj/versions/:id/amend` (frozen).

## Changes (no role or business effect)

- Read in India time with Refresh (`map-asof`); one action at a time; nothing chosen said (`map-error`); mapping several asked first with the count and the node.
- Splits (a node and a number each, adding up to the quantity, a reason of five when frozen) and norms (resource, unit, quantity per unit) checked before sending in summaries linked to the field (`split-error`, `norm-error`), the values kept.
- The grid a labelled region with row headers; 44 px targets. The server checks the sum again and raises the request on a frozen version.

## Acceptance checks (`e2e/proj-boq-pages.spec.js`, FR-157)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu | QS | on | Read in India time | Pass |
| Apply with nothing | QS | on | Said, linked to the node; nothing sent | Pass |
| Map several asks | QS | on | Dismissed: nothing sent; accepted: mapped | Pass |
| Splits 60 + 30 of 95 | QS | on | Said, kept; nothing sent; 35: mapped | Pass |
| Norm without unit | QS | on | Said, linked to Unit; fixed: saved | Pass |
| Frozen, short reason | QS | on | Said; nothing sent | Pass |
| Read-only role | SE | on | Grid shown; no bulk mapping | Pass |
| Restricted role | BD | on | No access, names `proj.version.view` | Pass |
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
