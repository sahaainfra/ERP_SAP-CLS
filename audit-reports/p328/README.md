# P328 Issue

The registered route is `/proj/issue`, permission `proj.issue.view`, menu: no (opened from the log), flag `ff.proj.p1006`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow, 166.6)). Source `src/client/modules/proj/IssuePage.jsx`.

Roles: The owner works the issue and resolves it with the resolution; a resolved issue is reopened by an amendment; a director reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p328-before-1280.png) | [After](p328-after-1280.png) |
| Tablet 768 × 1024 | [Before](p328-before-768.png) | [After](p328-after-768.png) |
| Phone 360 × 740 | [Before](p328-before-360.png) | [After](p328-after-360.png) |

Baseline at `b98ab2aa` as SE (synthetic `projRiskSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: Resolve greyed out without saying why; withdrawing, reopening and cancelling used a browser prompt (dismissed: nothing said); print failures silent; resolution and history times not in India time.

## Hooks and services traced

- `GET /proj/issues/:id`, `GET /proj/issues/:id/history`, `PATCH /proj/issues/:id`.
- `POST /proj/issues/:id/submit|withdraw|amend|cancel`; `GET /proj/issues/:id/print?format=html` through `fetchProjFile`.

## Changes (no role or business effect)

- Read in India time with Refresh (`iss-asof`); one action at a time, each saying it is working.
- The resolution checked (at least 10 characters) in a summary linked to the field, the text kept; withdrawing, reopening and cancelling ask why on the page (`iss-reason`).
- Resolution and history in India time; register and dashboard linked for the same project; 44 px targets.

## Acceptance checks (`e2e/proj-risk-pages.spec.js`, FR-168)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the log, not the menu | SE | on | Read in India time; cost 1,50,000.00 | Pass |
| Start | SE | on | IN_PROGRESS | Pass |
| Resolution "Fixed" | SE | on | Said, linked; text kept; nothing sent | Pass |
| Resolved | SE | on | RESOLVED; time in India time | Pass |
| Reopen asks why | PM | on | Too short said, nothing sent; then reopened | Pass |
| Reader | DIR | on | Shown; no Resolve | Pass |
| Restricted role | BD | on | No access, names `proj.issue.view` | Pass |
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
