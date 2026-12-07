# P324 Risk Dashboard

The registered route is `/proj/risk-dashboard`, permission `proj.risk.view`, menu: yes (Projects), flag `ff.proj.p1006`. Floorplan Overview page (audit: Exception (overview as panels and tables; cards to follow, 166.5)). Source `src/client/modules/proj/RiskDashboardPage.jsx`.

Roles: The project manager sees exposure against contingency, sets the score thresholds and the pool, and sends the monthly review; planning, site and commercial read; a director reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p324-before-1280.png) | [After](p324-after-1280.png) |
| Tablet 768 × 1024 | [Before](p324-before-768.png) | [After](p324-after-768.png) |
| Phone 360 × 740 | [Before](p324-before-360.png) | [After](p324-after-360.png) |

Baseline at `b98ab2aa` as PM (synthetic `projRiskSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: thresholds out of order sent to be refused; saving thresholds and sending a review not asked; withdrawing a review used a browser prompt; the trend a bare chart with no scale or table; heat-map cells and tiles small; no read time.

## Hooks and services traced

- `GET /proj/risk-dashboard?projectId=`, `PUT /proj/risk-settings`.
- `GET /proj/risk-settings`, `GET /proj/risk-reviews`, `POST /proj/risk-reviews`, `POST /proj/risk-reviews/:id/submit|withdraw`; tiles and cells link to `/proj/risks` with filters.

## Changes (no role or business effect)

- Read in India time with Refresh (`rk-asof`); tiles a stable grid of 44 px links; the heat map 44 px cells in the status tones, kept a 5 by 5 grid on a phone, empty cells named.
- The trend at a fixed scale with an axis and a table fallback (`rk-trend-table`).
- Thresholds and pool checked (whole scores, each level above the one before, an amount) in a summary linked to the field, then asked first; a review month checked, its sending asked, its withdrawal asking why on the page; 44 px targets.

## Acceptance checks (`e2e/proj-risk-pages.spec.js`, FR-164)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| No project chosen | PM | on | Asks to choose a project | Pass |
| Reached from the menu | PM | on | Risk EMV 38,00,000.00 reconciles with the register; pool 1,00,00,000.00 | Pass |
| Heat map | PM | on | Cell 4×5 holds 1; cell opens the filtered register | Pass |
| Thresholds out of order | PM | on | Said, linked to High; nothing sent | Pass |
| Thresholds asked | PM | on | Dismissed: nothing sent; accepted: saved | Pass |
| Review asked | PM | on | Dismissed: nothing sent (month named) | Pass |
| Reader | DIR | on | Figures shown; no thresholds form | Pass |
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
