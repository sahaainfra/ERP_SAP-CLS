# P331 Layers and Overlays

The registered route is `/proj/gis-config`, permission `proj.gis.view`, menu: yes (Projects), flag `ff.proj.p1007`. Floorplan Form (audit: Migrated). Source `src/client/modules/proj/GisConfigPage.jsx`.

Roles: The site engineer proposes map layers (GeoJSON or KML) and scanned site-plan overlays; the project manager approves them; the quantity surveyor reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p331-before-1280.png) | [After](p331-after-1280.png) |
| Tablet 768 × 1024 | [Before](p331-before-768.png) | [After](p331-after-768.png) |
| Phone 360 × 740 | [Before](p331-before-360.png) | [After](p331-after-360.png) |

Baseline at `4882106d` as SE (synthetic `projEnggSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a layer without a name or with broken GeoJSON, and an overlay with reversed corners or an opacity out of range, sent to be refused; propose buttons greyed out without saying why; sending and deleting not asked; withdrawing and cancelling used a browser prompt; no read time.

## Hooks and services traced

- `GET /proj/gis/layers?projectId=`, `POST /proj/gis/layers`, `POST /proj/gis/layers/import`, `POST /proj/gis/layers/:id/submit|withdraw|cancel`, `DELETE /proj/gis/layers/:id`.
- `GET /proj/gis/overlays?projectId=`, `POST /proj/gis/overlays`, `POST /proj/gis/overlays/:id/submit|withdraw|cancel`, `DELETE /proj/gis/overlays/:id`.
- Layer exports through `fetchProjFile`.

## Changes (no role or business effect)

- Read in India time with Refresh (`gisc-asof`); the project in the address; no project asks to choose one (`gisc-choose`).
- A layer checked before sending (`checkLayer`: a name of 2 to 120, content, GeoJSON that parses, at most 45 000 characters) in a summary linked to the field (`gisc-layer-error`); an overlay checked (`checkOverlay`: an image address, latitudes and longitudes, the south-west corner below and left of the north-east, opacity 5 to 100) (`gisc-overlay-error`); values kept.
- Sending and deleting asked first with the name; withdrawing and cancelling ask why on the page (`gisc-reason`, at least 5 characters); exports say they are working; tables labelled regions with row headers; 44 px targets.

## Acceptance checks (`e2e/proj-engg-pages.spec.js`, FR-171)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | SE | on | Approved live layer and draft overlay, the server's | Pass |
| One-letter name, broken GeoJSON | SE | on | Said, linked to Name; content kept; nothing sent | Pass |
| Corners reversed, opacity 4 | SE | on | Both said; values kept; nothing sent | Pass |
| Send and delete asked | SE | on | Dismissed: nothing sent (overlay named) | Pass |
| Withdraw asks why | SE | on | Too short said; then withdrawn | Pass |
| Good layer | SE | on | DRAFT | Pass |
| Reader | QS | on | Layers shown; no forms | Pass |
| Restricted role | BD | on | No access, names `proj.gis.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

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
