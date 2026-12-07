# P217 Team Leave Calendar

The registered route is `/leave/calendar`, permission `lv.team.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY), flag `ff.hr.p0707`. Floorplan Form (calendar report). Source `TeamLeaveCalendarPage.jsx`.

Roles: Managers, site roles, HR, payroll and audit see the team's leave for the sites they reach; employees have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p217-before-1280.png) | [After](p217-after-1280.png) |
| Tablet 768 × 1024 | [Before](p217-before-768.png) | [After](p217-after-768.png) |
| Phone 360 × 740 | [Before](p217-before-360.png) | [After](p217-after-360.png) |

Baseline at `1df04437` as HRMGR on this month. No overflow, no axe finding at any size, before or after. Targets under 44 px: 4 at 1280, 4 at 768, 4 at 360 before; 0, 0 and 0 after. Findings: the leave marks, Print and the links under 44 px (4); the month and site lost on reload; no statement of the month, people or days shown; marks labelled in English only; no read time.

## Hooks and services traced

- `useQuery([lv, calendar, from, siteId])` → `GET /hr/leave/calendar?from=&to=&siteId=`.
- Print: the browser's print of the page.

## Changes (no role or business effect)

- The month and site in the address (`month=yyyy-mm`, `site=`; exported `calendarParamsOf`), kept on reload and Back.
- "from … to …: n people away, d person-days · read on …"; a caption for the table; the marks' labels (approved or waiting, half day) and the empty text in en, hi and te.
- 44 px targets (marks, Print, links).

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-57)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Team Leave Calendar in the menu | Pass |
| People, marks = server | HRMGR | on | Rows and marks = `GET /hr/leave/calendar`; scope text; read time | Pass |
| Mark labelled | HRMGR | on | "Bhanu Rao, <day>: Casual leave, waiting for approval" | Pass |
| Month, site in address | HRMGR | on | `month=…&site=…` kept on reload; empty month said; Back returns | Pass |
| Reader | PAY | on | Same rows | Pass |
| Restricted role | EMP | on | No access, names `lv.team.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/leave-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (the requester cannot decide attendance requests, FR-51/FR-52; an employee holding the leave-approval right never sees her own leave, FR-56); register totals and the locked-period adjustment (the lock refused while requests are open, the locked view with its arrears list and the reopening asked with a reason, FR-53); overtime beyond the policy routed further (FR-51); timezone (India time read stamps on every page). Not exercised by these pages: permitted and declined location, accuracy tolerance, offline retry, duplicate punches and evidence privacy (the punch pages, P203–P206, FR-43/FR-46), overnight shift (P201, FR-41) and a changed roster (P199, FR-39).

Other checks (same run for P211–P220):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit (regenerated), E2E isolation (0 shared writers; the audit now recognises the `attSeed`/`lvSeed` fixtures as companies of their own) and the secret scan pass;
- unit tests `leave`, `attendance-register`, `attendance`, `list`, `list-api`, `client-route-permissions`, `ui-v3` and the i18n tests: 67 of 67 pass (the full unit suite was not run: it takes over 25 minutes);
- E2E `leave-pages` (FR-51 to FR-60): 10 passed on desktop, 10 skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `leave`, `register` (updated to answer the new confirms and the on-page cancel reason), `attendance`, `punches`, `labour` (20 passed), and `att-pages` FR-50 (the regularisation form shares RequestForm);
- the visual baselines of the 10 routes were regenerated (30 of 90 light, dark and high-contrast images changed, the rest identical) and the re-run passes.
- Seed: `e2e/hr-seed.js` `lvSeed` (the attendance company with Asha and Bhanu reporting to the supervisor, last year's and this year's accrual, Bhanu's and Asha's leave waiting, Asha's draft, Asha's overtime claim) and `workday`.

Commit: `d24b2b57`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P221 onwards (labour pages, `ff.hr.p0708`).
