# P208 Monthly Attendance Register

The registered route is `/att/register`, permission `att.register.view` (DIR, CFO, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY), flag `ff.hr.p0706`. Floorplan List report (exception). Source `MonthlyRegisterPage.jsx`.

Roles: Managers, site roles, finance, payroll and audit read; HR works a site out again (`can.recompute`) and locks from the lock page; exports for `att.register.export`; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p208-before-1280.png) | [After](p208-after-1280.png) |
| Tablet 768 × 1024 | [Before](p208-before-768.png) | [After](p208-after-768.png) |
| Phone 360 × 740 | [Before](p208-before-360.png) | [After](p208-after-360.png) |

Baseline at `d09ff34c` as HRMGR on last month (missing punch for Asha on the 4th). No overflow, no axe finding at any size, before or after. Targets under 44 px: 183 at 1280, 183 at 768, 183 at 360 before; 0, 0 and 0 after. Findings: 183 targets under 44 px (every day cell 28 px); the period, site and opened day lost on reload and Back; "Work out again" ran at once with no question and could be pressed twice; the note and the empty text in English only; no time read.

## Hooks and services traced

- `useQuery([att, register, period, siteId])` → `GET /att/register`; `[att, day, emp, date]` → `GET /att/day`.
- `POST /att/recompute`; exports `GET /att/register/export?format=xlsx|csv|pdf`, print `GET /att/register/print`.

## Changes (no server change, no role or business effect)

- The period, the site and the day opened in the address (`period=`, `site=`, `day=<employee>.<date>`; exported `registerParamsOf`), kept on reload and Back.
- "Work out again" asks first, says it is working and cannot be pressed twice; every day is a 44 px target (the register scrolls sideways inside its own frame, the page does not).
- "People: n · read on …" (`rgs-asof`); notes, the empty text and the day panel's name in en, hi and te.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-48)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Rows, totals = server | HRMGR | on | Rows and paid days = `GET /att/register`; the rows' paid days add up to the total | Pass |
| Day in address | HRMGR | on | `day=<Asha>.<4th>`; "Missing punch" open again on reload; Close drops it | Pass |
| Back | HRMGR | on | Period and rows kept on Back from Daily Attendance | Pass |
| Site in address | HRMGR | on | `site=` set | Pass |
| Recompute asks | HRMGR | on | Answered no: nothing sent; yes: "Worked out again", one POST | Pass |
| Export | HRMGR | on | `GET /att/register/export?format=csv` → 200 | Pass |
| Locked period | HRMGR | on | "Locked by" shown | Pass |
| Restricted role | EMP | on | No access, names `att.register.view` | Pass |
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
