# P207 Today's Attendance

The registered route is `/att/today`, permission `att.punch.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY, SECMGR), flag `ff.hr.p0705`. Floorplan Form (report, ATT-D). Source `TodayAttendancePage.jsx`.

Roles: Managers, site roles, payroll, audit and security read the day; HR changes a site's punch settings (`att.punch.settings`); others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p207-before-1280.png) | [After](p207-after-1280.png) |
| Tablet 768 × 1024 | [Before](p207-before-768.png) | [After](p207-after-768.png) |
| Phone 360 × 740 | [Before](p207-before-360.png) | [After](p207-after-360.png) |

Baseline at `d09ff34c` as HRMGR on today with one site. No overflow, no axe finding at any size, before or after. Targets under 44 px: 6 at 1280, 6 at 768, 6 at 360 before; 0, 0 and 0 after. Findings: 6 targets under 44 px (the counts that open punches, the links under the page); the day, project and opened punches lost on reload and Back; the settings sent unchecked (a reject accuracy finer than the flag accepted by the form), could be sent twice, refusals in one line; the empty text and "n percent present" in English only; no time read.

## Hooks and services traced

- `useQuery([att, report, date, projectId])` → `GET /att/report/today`; drill `GET /att/punches?siteId=&date=&result=`; `[att, settings, siteId]` → `GET /att/site-settings/:id`.
- `PUT /att/site-settings/:id`; export `GET /att/report/today/export`.

## Changes (no server change, no role or business effect)

- The day, the project and the punches opened in the address (`date=`, `project=`, `open=<site>.<bucket>`; exported `todayParamsOf`), kept on reload and Back.
- Exported `checkSettings(f)`: each number in its range and the reject accuracy not finer than the flag; refusals at their fields; Save says it is working and cannot be sent twice.
- "Sites: n · read on …" (`td-asof`); labels for the counts that open punches; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-47)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Totals = server | HRMGR | on | Present and rows = `GET /att/report/today`; export link carries the day | Pass |
| Opened punches in address | HRMGR | on | `open=<site>.present`, rows = present; kept on reload; Close drops it | Pass |
| Day in address | HRMGR | on | `date=` kept on reload; today drops it | Pass |
| Settings checked | HRMGR | on | Reject 20 m finer than flag 50 m said; nothing sent | Pass |
| Saved once | HRMGR | on | "Saved."; one PUT; 150 m on the server | Pass |
| Restricted role | EMP | on | No access, names `att.punch.view` | Pass |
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
