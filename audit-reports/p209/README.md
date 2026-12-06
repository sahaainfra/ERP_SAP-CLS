# P209 Daily Attendance

The registered route is `/att/daily`, permission `att.register.view` (DIR, CFO, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY), flag `ff.hr.p0706`. Floorplan List report. Source `DailyAttendancePage.jsx`.

Roles: The same readers as the register, each for the sites their role reaches; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p209-before-1280.png) | [After](p209-after-1280.png) |
| Tablet 768 × 1024 | [Before](p209-before-768.png) | [After](p209-after-768.png) |
| Phone 360 × 740 | [Before](p209-before-360.png) | [After](p209-after-360.png) |

Baseline at `d09ff34c` as HRMGR with last month worked out. No overflow, no axe finding at any size, before or after. Targets under 44 px: 98 at 1280, 98 at 768, 38 at 360 before; 0, 0 and 0 after. Findings: 98 targets under 44 px at 1280 (38 at 360: row links, column-move buttons, the links under the list); search, sort and page lost on reload and Back; the empty texts in English only.

## Hooks and services traced

- `ListReport` → `GET /att/daily`; export `GET /att/daily/export`; `useSession()`.

## Changes (no server change, no role or business effect)

- The list's search, sort, page, size and filters in the address (`address` mode), kept on reload and on Back from the register.
- Empty texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-49)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Count and rows = `GET /att/daily` total | Pass |
| Export scope | HRMGR | on | When offered, `x-export-rows` = total | Pass |
| Search, reload, Back | HRMGR | on | `q=Asha` kept on reload and on Back from the register | Pass |
| No match | HRMGR | on | No rows, said | Pass |
| Reader | SE | on | Own count = server | Pass |
| Restricted role | EMP | on | No access, names `att.register.view` | Pass |
| Empty company | HRMGR (new company) | on | "No attendance yet" | Pass |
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
