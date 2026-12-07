# P326 Risk

The registered route is `/proj/risk`, permission `proj.risk.view`, menu: no (opened from the register and the dashboard), flag `ff.proj.p1006`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow, 166.6)). Source `src/client/modules/proj/RiskPage.jsx`.

Roles: The owner assesses the risk and its response, records trigger readings and asks to close it; the project manager allocates and draws contingency; a director reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p326-before-1280.png) | [After](p326-after-1280.png) |
| Tablet 768 × 1024 | [Before](p326-before-768.png) | [After](p326-after-768.png) |
| Phone 360 × 740 | [Before](p326-before-360.png) | [After](p326-after-360.png) |

Baseline at `b98ab2aa` as SE (synthetic `projRiskSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the assessment sent to be refused; a part-unit reading sent; closure greyed out without saying why; contingency and release not asked; withdrawing, amending and cancelling used a browser prompt; the tab lost on reload; history not in India time.

## Hooks and services traced

- `GET /proj/risks/:id`, `PATCH /proj/risks/:id` (with `rowVersion`), `GET /proj/risks/:id/history`.
- `POST /proj/risks/:id/submit|withdraw|amend|cancel`, `POST /proj/risks/:id/contingency`, `POST /proj/risks/:id/contingency/:cid/release`, `POST /proj/risks/:id/triggers/:tid/reading|rearm`; `GET /proj/risks/:id/print?format=html` through `fetchProjFile`.

## Changes (no role or business effect)

- The tab in the address; read in India time with Refresh (`rk-asof`); Undo.
- The assessment checked before Save (`checkRiskEdit`: a title of 3 to 200, an owner, amounts, whole days, each action and trigger complete) in a summary linked to the field; a change by another person refused with the values kept.
- A reading checked (whole units) beside its row; closure justified (at least 10 characters) in a summary, the text kept; contingency checked and asked first with the amount; release asked.
- Withdrawing, amending and cancelling ask why on the page (`rk-reason`); print says it is working; tables labelled regions; 44 px targets.

## Acceptance checks (`e2e/proj-risk-pages.spec.js`, FR-166)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the register, not the menu | SE | on | Read in India time; CRITICAL; EMV 35,00,000.00 | Pass |
| Short title, part days | SE | on | Said, linked to Title; nothing sent | Pass |
| Changed by another person | SE | on | Refused, values kept | Pass |
| Tab in the address | SE | on | Response kept on reload | Pass |
| Reading 12.5 then 120 | SE | on | Said, nothing sent; then the trigger fires | Pass |
| Closure of 4 characters | SE | on | Said, text kept; nothing sent | Pass |
| Contingency | PM | on | Empty said; dismissed: nothing sent; accepted: 20,00,000.00 allocated | Pass |
| Reader | DIR | on | Shown; no Save | Pass |
| Restricted role | BD | on | No access, names `proj.risk.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server's own routes, rules unchanged): project role scope is the server's; scores, EMV, exposure and contingency figures are the server's and reconcile (the dashboard, register and risk show the same figure); issued minutes are locked and corrected only by an approved revision; edits are sent with the version read; maker and checker kept apart (the minute-taker sends, the chair approves; owners raise, the project manager approves risks, issues and contingency); India time.

Other checks (same run for P321–P330):
- eslint, the typecheck, the design-literal ratchet (1 015 lengths, baseline lowered from 1 026, no file worse), the page audit (unchanged: 459 migrated, 221 partly, 76 exceptions), route and navigation checks, flag catalogue, i18n coverage (`--check`, ratchet held; Hindi and Telugu given for the 42 new texts), hard-coded text (unchanged), E2E isolation (0 shared writers; the audit recognises `projRiskSeed`) and the secret scan pass;
- unit tests `tests/proj-risk-cls-checks.test.js` (meetings, minutes, thresholds and review months, new risks, the risk, contingency, readings and closure, issues and resolutions, progress): 7 passed;
- E2E `proj-risk-pages` (FR-161 to FR-170): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `proj-risk-pages`, `meetings`, `risk`, `gis`, `proj-boq-pages`, `project`, `project360` and `boq`: all passed, 0 failed (page specs skipped on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/proj-risk-seed.js` `projRiskSeed` (two project managers, the project director, a planner, a site engineer, a quantity surveyor, a director, the commercial manager and a business developer; a road project with the main camp and chainages CH0 to CH2 placed on the map; "Weekly progress meeting 12" issued with one action and a draft coordination meeting; a pool of 1,00,00,000, a critical and a medium risk, EMV 38,00,000 in all; the issue "Tower crane breakdown"; Earthwork progress 100 %, 50 %, 0 %).
- Regression specs updated: `e2e/meetings.spec.js` (sending asked first; the revision's reason given on the page) and `e2e/risk.spec.js` (thresholds asked first).

Commit: `754305d4` (pages), `716544bc` (heat map on a phone). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P331 onwards.
