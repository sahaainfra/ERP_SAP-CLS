# P335 Drawing Register

The registered route is `/engg/drawings`, permission `engg.drawing.view`, menu: yes (Engineering), flag `ff.engg.p1101`. Floorplan List report (audit: Migrated). Source `src/client/modules/engg/DrawingsPage.jsx`.

Roles: Document control registers drawings with their first revision; design reads and works on them; quality control reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p335-before-1280.png) | [After](p335-after-1280.png) |
| Tablet 768 × 1024 | [Before](p335-before-768.png) | [After](p335-after-768.png) |
| Phone 360 × 740 | [Before](p335-before-360.png) | [After](p335-after-360.png) |

Baseline at `4882106d` as DOC (synthetic `projEnggSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a drawing without its number, title or revision sent to be refused; the search and project lost on reload and on Back; Create could be sent twice.

## Hooks and services traced

- `GET /engg/drawings` (search, sort, page, `filter[...]`), `POST /engg/drawings`, `GET /engg/project-options`.

## Changes (no role or business effect)

- The list state in the address through `ListReport address`, the project kept with `filter[projectId]`.
- A new drawing checked (`checkNewDrawing`: project, a number of 2 to 60, a title of 3 to 200, a date, a revision of 1 to 10) in a summary linked to the field (`eg-error`), the values kept; Create says it is working and is sent once.
- Links in a labelled list; 44 px targets.

## Acceptance checks (`e2e/proj-engg-pages.spec.js`, FR-175)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | DOC | on | Both drawings for the project | Pass |
| One-character number, short title, no revision | DOC | on | Said, linked to Number; title kept; nothing sent | Pass |
| Search in the address | DOC | on | Kept with the project on reload and on Back | Pass |
| Reader | QCE | on | Listed; no New | Pass |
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
