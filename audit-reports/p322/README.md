# P322 Meeting

The registered route is `/proj/meeting`, permission `proj.meeting.view`, menu: no (opened from Meetings and the tracker), flag `ff.proj.p1005`. Floorplan Form (audit: Migrated (partly; anchor tabs of ObjectPage to follow, 166.6)). Source `src/client/modules/proj/MeetingPage.jsx`.

Roles: The minute-taker writes the minutes, attendees, decisions and actions and sends them to the chair; the chair approves and issues; owners start and close their actions; the commercial manager reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p322-before-1280.png) | [After](p322-after-1280.png) |
| Tablet 768 × 1024 | [Before](p322-before-768.png) | [After](p322-after-768.png) |
| Phone 360 × 740 | [Before](p322-before-360.png) | [After](p322-after-360.png) |

Baseline at `b98ab2aa` as SE (synthetic `projRiskSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: an agenda item, decision or action without its text, owner or date sent to be refused, the reply on the wrong tab; the tab lost on reload; sending and deleting not asked; withdrawing, cancelling and amending used a browser prompt (dismissed: nothing said); print and PDF failures silent; issue and change times not in India time.

## Hooks and services traced

- `GET /proj/meetings/:id`, `PATCH /proj/meetings/:id` (with `version`), `DELETE /proj/meetings/:id`.
- `POST /proj/meetings/:id/submit|withdraw|cancel|amend`; `PATCH /proj/meeting-actions/:id` (start, done); `GET /proj/meetings/:id/history`.
- `GET /proj/meetings/:id/print` and `GET /proj/meetings/:id/document?format=pdf` through `fetchProjFile`.

## Changes (no role or business effect)

- The tab in the address (minutes, attendees, actions, approvals); read in India time with Refresh (`mtg-asof`); Undo drops unsaved changes.
- The minutes checked before Save (`checkMeetingEdit`: a title up to 200, a date, the chair and minute-taker, each attendee named, each agenda item, decision and action given its text, owner and date); the summary opens the tab of the first problem and links to the field; values kept; a change by another person refused with the values kept.
- Sending to the chair and deleting asked first with what they touch; withdrawing, cancelling and amending ask why on the page (`mtg-reason`, at least 5 characters); amend opens the new revision.
- Print and PDF say they are working and what went wrong; issued and change times in India time; the actions table a labelled region with translated priorities; 44 px targets.

## Acceptance checks (`e2e/proj-risk-pages.spec.js`, FR-162)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the list, not the menu | SE | on | Read in India time; draft shown | Pass |
| Tab in the address | SE | on | Actions kept on reload | Pass |
| Empty agenda item, action without owner | SE | on | Both said, Minutes tab opened; nothing sent; values kept | Pass |
| Changed by another person | SE | on | Refused, values kept; Undo then reload shows theirs | Pass |
| Send asks | SE | on | Dismissed: nothing sent (chair named) | Pass |
| Delete asks | PM | on | Dismissed: nothing sent (title named) | Pass |
| Issued minutes | PM | on | Issued in India time; locked; PDF downloaded | Pass |
| Revise asks why | PM | on | Too short said; nothing sent | Pass |
| Reader | COMMGR | on | Shown; no Revise | Pass |
| Restricted role | BD | on | No access, names `proj.meeting.view` | Pass |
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
