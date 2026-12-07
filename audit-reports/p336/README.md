# P336 Drawing

The registered route is `/engg/drawing`, permission `engg.drawing.view`, menu: no (opened from the register), flag `ff.engg.p1101`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow)). Source `src/client/modules/engg/DrawingPage.jsx`.

Roles: Document control edits the drawing, adds revisions, sends them for approval and distributes controlled copies; design approves; quality control reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p336-before-1280.png) | [After](p336-after-1280.png) |
| Tablet 768 × 1024 | [Before](p336-before-768.png) | [After](p336-after-768.png) |
| Phone 360 × 740 | [Before](p336-before-360.png) | [After](p336-after-360.png) |

Baseline at `4882106d` as DOC (synthetic `projEnggSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: reasons for cancelling and withdrawing asked in a browser prompt; a revision and a distribution sent to be refused; the tab and compare choice lost on reload; no read time; a change by another person not said clearly.

## Hooks and services traced

- `GET /engg/drawings/:id`, `PATCH /engg/drawings/:id` (with `rowVersion`), `POST /engg/drawings/:id/:action` (revisions, distribute, cancel), `GET /engg/drawings/:id/history`, `GET /engg/drawings/compare`.
- `POST /engg/revisions/:id/submit|withdraw|cancel`, `DELETE /engg/revisions/:id`; print through `fetchEnggFile`.

## Changes (no role or business effect)

- The tab and compare revisions in the address; read in India time with Refresh (`dwg-asof`).
- Details checked (`checkDrawingEdit`) and a change by another person refused with the values kept (`dwg-edit-error`); a revision checked (`checkRevision`: a label, a change note of at least 5) (`rev-error`); copies checked (`checkDistribute`: an issued revision, holders) (`dist-error`).
- Sending a revision and deleting asked first; cancelling the drawing and withdrawing or cancelling a revision ask why on the page (`dwg-reason`).
- Revisions keep their supersedes links and approval trail; history and acknowledgements in India time; print says it is working; tables labelled regions; 44 px targets.

## Acceptance checks (`e2e/proj-engg-pages.spec.js`, FR-176)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Not in the menu | DOC | on | Reached from the register; read in India time | Pass |
| Revision A issued | DOC | on | Shown ISSUED; history in India time | Pass |
| No label, short note | DOC | on | Said, linked to Label; note kept; nothing sent | Pass |
| Cancel asks why | DOC | on | Too short said; nothing sent | Pass |
| Changed by another person | DOC | on | Refused; title kept | Pass |
| Tab in the address | DOC | on | Copies kept on reload | Pass |
| Empty distribution | DOC | on | Revision and holders said | Pass |
| Reader | QCE | on | Shown; no edit or new revision | Pass |
| Restricted role | BD | on | No access, names `engg.drawing.view` | Pass |
| Three sizes | DOC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server's own routes, rules unchanged): M-PROJ: project role scope, active revisions and baselines are the server's; Project 360 and the portfolio show the server's health. M-ENGG: drawing revisions keep their supersedes links and approval trail; only the current IFC revision reaches the site; a superseded revision's copies stay closed; a rejected or superseded revision is not offered for distribution; download and print stay accessible; no IFC model or native DWG processing is inferred (files are shown as stored). Edits are sent with the version read; maker and checker kept apart; India time.

Other checks (same run for P331–P340):
- eslint, the typecheck, the design-literal ratchet (1 009 lengths, baseline lowered from 1 015, no file worse), the page audit (unchanged: 459 migrated, 221 partly, 76 exceptions), route and navigation checks, flag catalogue, i18n coverage (`--check`, ratchet held; Hindi and Telugu given for the 54 new texts), hard-coded text (unchanged), E2E isolation (0 shared writers; the audit recognises `projEnggSeed`) and the secret scan pass;
- unit tests `tests/proj-engg-cls-checks.test.js` (layers, overlays, new drawings and their details, revisions and copies, new transmittals and responses): 5 passed;
- E2E `proj-engg-pages` (FR-171 to FR-180): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- the shared `Link` now passes its other props (class, name, test id, style, `aria-current`) to the anchor. E2E regression on desktop over every spec that uses a test id set on a `Link` (34 specs) plus `gis`, `project360`, `engg`, `rfi`, `proj-risk-pages`, `proj-boq-pages`, `project` and `register`: 97 passed. The first parallel run hit the server's rate limit; the failures were re-run with fewer workers and all passed. On mobile, `gis`, `project360`, `engg`, `rfi`, `project` and `register`: 8 passed (one passed on its re-run);
- visual compare of the 38 other routes whose `Link`s carry a class, style or `aria-current`: 35 unchanged. `/finance/revenue-recognition` differs at 360 px, but it shows the no-access screen (no `Link` drawn); only the heading wraps differently, so its baseline was left for its owner;
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/proj-engg-seed.js` `projEnggSeed` (project manager, site engineer, quantity surveyor, two document controllers, a designer, a quality control engineer, the construction manager and a business developer; the road project "Ring road package 2" with an overdue milestone, a critical risk and the issue "Tower crane breakdown", and the flyover project; an approved site-boundary layer and a draft overlay; drawing STR-101 revision A issued for construction with a copy for the site engineer, STR-102 revision P1 for approval; a draft transmittal to Mehta Associates; a critical RFI "Sleeve clashes with beam B12 bars").
- Regression specs updated: `e2e/engg.spec.js` and `e2e/gis.spec.js` (sending asked first), `e2e/rfi.spec.js` (impact in Indian grouping).

Commit: `37343227` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P341 onwards.
