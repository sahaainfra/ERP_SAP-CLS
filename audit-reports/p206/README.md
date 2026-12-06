# P206 Attendance Anomalies

The registered route is `/att/anomalies`, permission `att.anomaly.view` (DIR, HRMGR, PD, PM, CM, WSUP, AUD), flag `ff.hr.p0705`. Floorplan Form (worklist). Source `AnomaliesPage.jsx`.

Roles: HR, the project and site managers review (`att.anomaly.review`); the director, construction manager and auditor read; nobody reviews their own punch (server); others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p206-before-1280.png) | [After](p206-after-1280.png) |
| Tablet 768 × 1024 | [Before](p206-before-768.png) | [After](p206-after-768.png) |
| Phone 360 × 740 | [Before](p206-before-360.png) | [After](p206-after-360.png) |

Baseline at `d09ff34c` as HRMGR with Bhanu's outside-fence punch open. No overflow, no axe finding at any size, before or after. Targets under 44 px: 3 at 1280, 3 at 768, 1 at 360 before; 0, 0 and 0 after. Findings: 3 targets under 44 px at 1280; the filters lost on reload and Back; a decision without a note said only in a banner, the note field not marked or focused; a bulk decision made at once with no question; decisions could be pressed twice; a reader shown the note, ticks and buttons the server refuses; the kinds, statuses and notes in English only; no time read.

## Hooks and services traced

- `useQuery([att, anomalies, status, type])` → `GET /att/anomalies?status=&type=&limit=200`; `useSession()` (may review).
- `POST /att/anomalies/:id/review`, `POST /att/anomalies/bulk-review`; the selfie `GET /att/punches/:id/selfie` (reviewers only, unchanged).

## Changes (no server change, no role or business effect)

- The filters in the address (`status=`, `type=`; exported `anomalyFiltersOf`), kept on reload and on Back.
- A decision without a note of 5 characters is said at the note, which takes the focus; a decision for the rows ticked asks first; decisions say they are working and cannot be pressed twice; a reader who may not review sees the worklist without the note, ticks or buttons.
- "Shown: n · read on …" (`an-asof`); kinds, statuses, notes and row labels in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-46)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Worklist = server | HRMGR | on | Rows and "Shown: n" = `GET /att/anomalies?status=OPEN`; one OUTSIDE_FENCE | Pass |
| Filters in address | HRMGR | on | `status=ALL&type=MOCK_LOCATION` kept on reload and Back; defaults drop them | Pass |
| Note first | HRMGR | on | "note first"; the note focused; nothing sent | Pass |
| Bulk asks | HRMGR | on | "Accept the 1 rows ticked" answered no: nothing sent | Pass |
| Decided once | HRMGR | on | Accepted (or sent on to the HR manager); one POST | Pass |
| Reader | AUD | on | Rows = server, no note, no Accept | Pass |
| Own punch, privacy | EMP (Bhanu) | on | `GET /att/anomalies` → 403; the page names `att.anomaly.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/att-pages.spec.js` (all through the server's own routes, rules unchanged): location allowed and declined, the accuracy read (FR-43); an overnight shift's examples (FR-41); offline retry and the same punch sent twice made once (FR-43); the selfie and the review kept to reviewers, nobody reviewing their own punch (FR-46); approver separation and a correction in a locked period raised as arrears (FR-50); the register's totals and the locked period shown (FR-48). Not exercised here: a changed roster (covered for the roster planner, P199, FR-39) and accuracy tolerance at the fence edge (the server's rule, unit-tested in `tests/punches.test.js`).

Other checks (same run for P201–P210):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `attendance-register`, `attendance`, `punches`, `client-route-permissions`, `ui-v3` and the i18n tests (`i18n-lint`, `i18n-words`, `i18n-api`): 47 of 47 pass (the full unit suite was not run: it takes over 25 minutes);
- E2E `att-pages` (FR-41 to FR-50): 10 passed on desktop, 10 skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `attendance`, `punches`, `register`, `labour` (18 passed);
- the visual baselines of the 10 routes were regenerated (36 of 90 light, dark and high-contrast images changed, the rest identical) and the re-run passes.
- Seed: `e2e/hr-seed.js` `attSeed` (a fenced site, a crew, an approved policy assigned to the company, last month's punches with one missing, today's punches inside and outside the fence, a regularisation sent).

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
