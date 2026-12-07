# P325 Risk and Opportunity Register

The registered route is `/proj/risks`, permission `proj.risk.view`, menu: yes (Projects), flag `ff.proj.p1006`. Floorplan List report (audit: Migrated). Source `src/client/modules/proj/RisksPage.jsx`.

Roles: Planning, site and commercial raise risks and opportunities with their exposure; the project manager approves; a director reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p325-before-1280.png) | [After](p325-after-1280.png) |
| Tablet 768 × 1024 | [Before](p325-before-768.png) | [After](p325-after-768.png) |
| Phone 360 × 740 | [Before](p325-before-360.png) | [After](p325-after-360.png) |

Baseline at `b98ab2aa` as PM (synthetic `projRiskSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a short title or an amount in words sent to be refused; the search, page and project filter lost on reload and on Back; scores shown before the server had worked them out.

## Hooks and services traced

- `GET /proj/risks` (search, sort, page, `filter[projectId|type|status|level|probability|impact]`), `POST /proj/risks`.

## Changes (no role or business effect)

- The list state in the address with the project filter kept; a note that scores and EMV are the server's.
- A new risk (project, a title of 3 to 200, an owner, an amount, an action's due date) checked before sending in a summary linked to the field (`rk-error`), the values kept; 44 px targets.

## Acceptance checks (`e2e/proj-risk-pages.spec.js`, FR-165)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PM | on | Both seeded risks for the project | Pass |
| Short title, amount in words | PM | on | Said, linked to Title; values kept; nothing sent | Pass |
| Search in the address | PM | on | Kept with the project on reload and on Back | Pass |
| Reader | DIR | on | Listed; no New | Pass |
| Restricted role | BD | on | No access, names `proj.risk.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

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
