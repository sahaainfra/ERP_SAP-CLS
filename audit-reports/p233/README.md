# P233 Training Calendar

The registered route is `/training`, permission `hr.session.view` (DIR, HRMGR, PM, CM, SE, WSUP, AUD, HSEE), flag `ff.hr.p0710`. Floorplan Calendar (with the session form). Source `src/client/modules/hr/TrainingCalendarPage.jsx`.

Roles: HR and the safety engineer plan sessions (`hr.session.manage`); others with `hr.session.view` read the calendar without Plan; employees have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p233-before-1280.png) | [After](p233-after-1280.png) |
| Tablet 768 × 1024 | [Before](p233-before-768.png) | [After](p233-after-768.png) |
| Phone 360 × 740 | [Before](p233-before-360.png) | [After](p233-after-360.png) |

Baseline at `c10971f1` as HRMGR on this month (an approved session and a draft). Before, the page did not take part in the area's 44 px rules (`hr-cls`), so its buttons and links were under 44 px. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the sessions as 20 px chips, the month arrows 34 px wide; the month and the open form lost on reload; dropping a chip moved a session at once with no undo; the form sent unchecked, refusals in one line; closing the form threw away what was typed; no read time.

## Hooks and services traced

- `useQuery([trn, calendar, from, to])` → `GET /hr/sessions/calendar?from=&to=`; courses `GET /hr/training/courses`.
- `POST /hr/sessions`, `PATCH /hr/sessions/:id` (a move, with `version`), `POST /hr/sessions/:id/submit`.

## Changes (no role or business effect)

- The month (`month=`; exported `calMonthOf`) and the open new-session form (`new=1`) in the address, kept on reload.
- A dropped session moves only on Move (`tcal-move-go`), says it is working, and can be undone.
- Session form: exported `checkSession` (course, start, end after start, seats from 1); a summary (`sf-summary`) linked to each field (`sf-f-*`) with the server's refusals; Save and Send cannot be pressed twice; closing with something typed asks first.
- "Read on …" with Refresh; texts in en, hi and te; 44 px chips, arrows and buttons.

## Acceptance checks (`e2e/trn-pages.spec.js`, FR-73)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Sessions = server | HRMGR | on | Chips = `GET /hr/sessions/calendar` for the month | Pass |
| Month and form in address | HRMGR | on | `month=`, `new=1` kept on reload | Pass |
| Move only on Move, undone | HRMGR | on | Draft moved to a later day only after Move; the server's start day changes; Undo puts it back | Pass |
| Summary first | HRMGR | on | Course and dates listed; nothing sent | Pass |
| Closing asks | HRMGR | on | Dismissed: the form stays | Pass |
| Reader | SE | on | Calendar, no Plan | Pass |
| Restricted role | EMP | on | No access, names `hr.session.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date, time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/trn-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (the KPI created by one HR user is activated by another; a letter is approved before HR issues it, FR-71; readers see the calendar, the matrix and the compliance without actions, FR-73/FR-76/FR-77); own data only (an employee sees their own letters, training and performance, and their own row of the skill matrix is not offered for an assessment, FR-76); totals equal to the server's (calendar, seats, certificate count, matrix totals, compliance figures, KPI score); a change made meanwhile refused (a session move sends its `version`, FR-73); timezone (India time read stamps on every page, session times and history in India time). Not exercised by these pages: the review approval chain and the performance letter (P241 onwards, `e2e/performance.spec.js` AC-01), the QR sign-in through the phone camera (only the code, FR-78).

Other checks (same run for P231–P240):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030; no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now complete for `trn` and `prf`), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit now recognises the `trnSeed` fixture) and the secret scan pass;
- unit tests `training` (with the new "an employee lists certificate types and records their own" case), `ess`, `performance`, `ui-v3`, `telugu-pack59` and the i18n tests: 39 of 39 pass (the full unit suite was not run here: it takes over 25 minutes; CI runs it);
- E2E `trn-pages` (FR-71 to FR-80): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `training`, `performance` and `ess` on desktop (3 passed) and mobile (3 passed); `hr-pages`, `hr-deploy-pages`, `hr-recruit-pages`, `att-pages`, `leave-pages`, `labour-pages`, `partner-pages` and `item-rate-pages` on desktop (70 passed) — they share `hr-pages.css` and the list report's row menu;
- the visual baselines of the ten routes: 33 light, dark and high-contrast images regenerated (their no-access state had been recorded under another role and wrapped differently), then the re-run passes.
- Seed: `e2e/hr-seed.js` `trnSeed` (the leave company with a safety engineer; letters of Asha and Bhanu; courses, certificate types and skills; an approved session with two nominees and a draft; Asha's verified card and Bhanu's expired licence; Asha assessed in Shuttering; the KPI "Tasks on time", the cycle opened and last month computed).

Commit: `a7449b7d`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P241 onwards.
