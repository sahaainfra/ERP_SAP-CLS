# P213 Period Lock

The registered route is `/att/lock`, permission `att.register.view` (DIR, CFO, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY), flag `ff.hr.p0706`. Floorplan Form. Source `PeriodLockPage.jsx`.

Roles: HR locks a period after its last day (`can.lock`, `att.period.lock`) and asks to reopen (another HR manager and the finance head decide); other readers see the checklist and the lock; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p213-before-1280.png) | [After](p213-after-1280.png) |
| Tablet 768 × 1024 | [Before](p213-before-768.png) | [After](p213-after-768.png) |
| Phone 360 × 740 | [Before](p213-before-360.png) | [After](p213-after-360.png) |

Baseline at `1df04437` as HRMGR on last month (one regularisation, one overtime claim and one missing punch open). No overflow, no axe finding at any size, before or after. Targets under 44 px: 2 at 1280, 2 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the two links under the page under 44 px; the period and site lost on reload; the lock made with no question and could be pressed twice; the reason to reopen sent unchecked and refused in one line; the checklist lines and notes in English only; no read time.

## Hooks and services traced

- `useQuery([att, lock, period, siteId])` → `GET /att/periods/status`; `[att, arrears, start]` → `GET /att/arrears?periodStart=&status=OPEN`.
- `POST /att/period-locks` (period, siteId), `POST /att/period-locks/:id/reopen` (reason).

## Changes (no role or business effect)

- The period and the site in the address (`period=`, `site=`; exported `lockParamsOf`), kept on reload and Back.
- The lock asks first ("Once locked the register does not change …"), says it is working and cannot be pressed twice; the server's refusal (requests open, missing punches) is said in a summary; a period not ended says why the lock is disabled.
- The reason to reopen is checked on the page (5 characters) in a summary linked to the field, with the server's refusals; what was typed stays; "Read on …"; checklist and notes in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-53)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Period Lock in the menu | Pass |
| Checklist = server | HRMGR | on | 1 regularisation, 1 overtime request, missing punch on the 4th = `GET /att/periods/status` | Pass |
| Period, site in address | HRMGR | on | `period=…&site=…` kept on reload | Pass |
| Asks first | HRMGR | on | Answered no: nothing sent | Pass |
| Refused while open | HRMGR | on | Answered yes: "cannot be locked yet" in the summary; one POST | Pass |
| Reopen reason checked | HRMGR | on | "no": summary focused, value kept, nothing sent; valid: "another HR manager and the finance head" | Pass |
| Not ended | HRMGR | on | This month: lock disabled, "has not ended" | Pass |
| Locked-period adjustment | HRMGR | on | Locked view with "Corrections kept as arrears" | Pass |
| Reader | AUD | on | Reopening waits shown, no reopen form; "Only the HR manager locks a period" | Pass |
| Restricted role | EMP | on | No access, names `att.register.view` | Pass |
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
