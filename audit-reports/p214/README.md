# P214 Apply Leave

The registered route is `/leave/apply`, permission `hr.application.create` (HRMGR, PM, CM, SE, WSUP, EMP), flag `ff.hr.p0707`. Floorplan Form. Source `ApplyLeavePage.jsx`.

Roles: Each person applies for themself; those who see the team (`lv.team.view`) may name the employee; the reporting manager approves, the HR manager too beyond 10 days or for a special type; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p214-before-1280.png) | [After](p214-after-1280.png) |
| Tablet 768 × 1024 | [Before](p214-before-768.png) | [After](p214-after-768.png) |
| Phone 360 × 740 | [Before](p214-before-360.png) | [After](p214-after-360.png) |

Baseline at `1df04437` as EMP (Asha) with this year's balances and Bhanu away next week. No overflow, no axe finding at any size, before or after. Targets under 44 px: 1 at 1280, 1 at 768, 1 at 360 before; 0, 0 and 0 after. Findings: the link under the page under 44 px; Send disabled with no word why (a short reason, a problem found); nothing in the address (a link from the calendar could not open a date); the server's refusals in one line; the half-day choices and the preview in English only.

## Hooks and services traced

- `useQuery([hr, me])`, `[lv, types, employeeId]` → `GET /hr/leave/type-options`, `[lv, check, …]` → `GET /hr/leave/check` (days, balance after, clashes, problems), `[lv, balance, employeeId]` → `GET /hr/leave/balance`.
- `POST /hr/applications` (save or send), then `/leave/my?done=`.

## Changes (no role or business effect)

- The type and the dates in the address (`type=`, `from=`, `to=`), read on opening and written as they change.
- Exported `checkLeave`: a type, the dates (the last not before the first), half a day only for one day, a reason of 5 characters, the certificate when asked and, to send, nothing the server's check found; every problem in a summary (`al-summary`) linked to its field, with the server's refusals; what was typed stays; saving says it is working and cannot be pressed twice.
- Half-day choices, days, balance and clash texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-54)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | EMP | on | Apply Leave in the menu | Pass |
| From the address | EMP | on | `type=`, `from=`, `to=` fill the form; kept on reload | Pass |
| Days, balance = server | EMP | on | "1 day", balance after = `GET /hr/leave/check` | Pass |
| Team away | EMP | on | "Bhanu Rao" on the same day | Pass |
| Summary first | EMP | on | Reason and order listed; link focuses Reason; nothing sent; delegate kept | Pass |
| Saved once | EMP | on | Draft saved: My Leave "was saved as a draft"; one POST; `done=` leaves the address | Pass |
| Restricted role | AUD | on | No access, names `hr.application.create` | Pass |
| Three sizes | EMP | on | No overflow, 44 px, no axe | Pass |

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
