# P220 Year-End Processing

The registered route is `/leave/year-end`, permission `lv.yearend.run` (HRMGR), flag `ff.hr.p0707`. Floorplan Form. Source `YearEndPage.jsx`.

Roles: Only HR runs year-end, once a year, when no application of the year waits; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p220-before-1280.png) | [After](p220-after-1280.png) |
| Tablet 768 × 1024 | [Before](p220-before-768.png) | [After](p220-after-768.png) |
| Phone 360 × 740 | [Before](p220-before-360.png) | [After](p220-after-360.png) |

Baseline at `1df04437` as HRMGR on last year (balances of two people, nothing waiting). No overflow, no axe finding at any size, before or after. Targets under 44 px: 2 at 1280, 2 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the two links under the page under 44 px; the year lost on reload; any number sent to the server as a year; the run disabled with no word why; the run could be pressed twice; the note in English only; no read time.

## Hooks and services traced

- `useQuery([lv, yearend, year])` → `GET /hr/leave/year-end/preview?year=`; `[lv, yearend-runs]` → `GET /hr/leave/year-end`.
- `POST /hr/leave/year-end` (year).

## Changes (no role or business effect)

- The year in the address (`year=`; exported `yearOf`), kept on reload; a year outside 2000–2100 is said at the field and nothing is asked of the server.
- Why the run is disabled is said beside it (done already, applications waiting with a link to Leave Approvals, nothing to process); the run asks first, says it is processing and cannot be pressed twice; a failure is said in a summary with what to do.
- Totals labelled in days, the plan with a caption and the read time; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-60)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Year-End Processing in the menu | Pass |
| Plan = server | HRMGR | on | Rows and the four totals = `GET /hr/leave/year-end/preview`; read time | Pass |
| Not a year | HRMGR | on | 199: said at the field, no request | Pass |
| Waiting said | HRMGR | on | This year: applications wait, run disabled, why said; `year=` kept on reload | Pass |
| Asks first, once | HRMGR | on | No: nothing sent; yes: "was processed: n people"; one POST | Pass |
| Run once | HRMGR | on | Done shown, disabled "done already"; a second POST refused | Pass |
| Restricted role | PAY | on | No access, names `lv.yearend.run` | Pass |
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
