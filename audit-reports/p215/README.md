# P215 My Leave

The registered route is `/leave/my`, permission `hr.application.view` (DIR, HRMGR, PD, PM, CM, SE, WSUP, AUD, PAY, EMP), flag `ff.hr.p0707`. Floorplan Report. Source `MyLeavePage.jsx`.

Roles: Each person sees their own balances and applications and acts on them (`can.*` from the server); others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p215-before-1280.png) | [After](p215-after-1280.png) |
| Tablet 768 × 1024 | [Before](p215-before-768.png) | [After](p215-after-768.png) |
| Phone 360 × 740 | [Before](p215-before-360.png) | [After](p215-after-360.png) |

Baseline at `1df04437` as EMP (Asha) with a draft and an application sent. No overflow, no axe finding at any size, before or after. Targets under 44 px: 8 at 1280, 8 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the action buttons and links under 44 px (8 at 1280); withdraw, cancel and amend asked their reason in a browser prompt; a draft deleted at once with no question; actions could be pressed twice; the year fixed to this one, no status filter; the note after applying stayed in the address; no count or read time.

## Hooks and services traced

- `useQuery([lv, my, year])` → `GET /hr/leave/my?year=`.
- `POST /hr/applications/:id/{submit,withdraw,cancel,amend}`, `DELETE /hr/applications/:id`; print `GET /hr/applications/:id/print`.

## Changes (no role or business effect)

- The leave year and the status in the address (`year=`, `status=`; exported `myLeaveParamsOf`), kept on reload; the note after an application is said once and `done=`/`sent=` leave the address.
- Withdraw, cancel and amend ask their reason on the page (5 characters, said before anything is sent, the server's refusal shown inside); a draft is deleted only after asking; actions say they are working, cannot be pressed twice and name the application they are for.
- "Applications: n · days: x · read on …"; balance table caption in days; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-55)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | EMP | on | My Leave in the menu | Pass |
| Balances, applications = server | EMP | on | Rows and the CL balance = `GET /hr/leave/my`; count and days; read time | Pass |
| Status, year in address | EMP | on | `status=DRAFT` 1 row, kept on reload; `year=` last year = server, kept on reload; this year drops it | Pass |
| Reason on the page | EMP | on | "no" said, nothing sent; valid: "was withdrawn", one POST | Pass |
| Delete asks | EMP | on | No: nothing sent; yes: "was deleted" | Pass |
| Balance back | EMP | on | Nothing reserved after the withdrawal (server) | Pass |
| Restricted role | CFO | on | No access, names `hr.application.view` | Pass |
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
