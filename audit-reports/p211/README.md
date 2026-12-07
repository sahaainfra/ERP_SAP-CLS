# P211 Overtime Request

The registered route is `/att/overtime`, permission `hr.overtime_request.create` (HRMGR, PM, CM, SE, WSUP, EMP), flag `ff.hr.p0706`. Floorplan Report. Source `OvertimeRequestPage.jsx (RequestForm.jsx, kind overtime)`.

Roles: The employee claims or asks for overtime for themself; supervisors and HR name the employee; the supervisor approves, the project manager beyond 4 hours a day or 50 a month, the HR manager outside the policy; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p211-before-1280.png) | [After](p211-after-1280.png) |
| Tablet 768 × 1024 | [Before](p211-before-768.png) | [After](p211-after-768.png) |
| Phone 360 × 740 | [Before](p211-before-360.png) | [After](p211-after-360.png) |

Baseline at `1df04437` as EMP (Asha) with one overtime claim of 1.5 hours sent last month. No overflow, no axe finding at any size, before or after. Targets under 44 px: 4 at 1280, 4 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the links under the page and the print and withdraw buttons under 44 px (4 at 1280); the requests made were a plain list with no scope, month, status or hours: no filter, no count, no total.

## Hooks and services traced

- `useQuery([hr, regs, overtime, month, status])` → `GET /hr/overtime-requests?pageSize=25&filter[status]=&filter[workDate][between]=` (list with `meta.total` and `meta.totals.minutes`); `[hr, me]` → `GET /hr/employees/me`.
- `POST /hr/overtime-requests` (save or send), `POST /hr/overtime-requests/:id/{submit,withdraw}`, `DELETE /hr/overtime-requests/:id`; print `GET /hr/overtime-requests/:id/print`.

## Changes (no role or business effect)

- The requests below the form are a small report: the month and the status in the address (`month=`, `status=`; exported `otReportOf`, `monthSpan`), kept on reload and Back; "Requests: n · hours: h · in yyyy-mm · status" from the server's count and its total of the minutes over the whole filtered set; an Hours column; a month or status with nothing says so.
- Server: the overtime list's minutes column is totalled (`total: true`, additive in `meta.totals`); nothing else changes.
- The form keeps the P210 summary (hours from 0.25 to 12 checked before sending, the field focused, the values kept); 44 px targets; texts in en, hi and te.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-51)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | EMP | on | Overtime Request is in the menu | Pass |
| Rows and hours = server | EMP | on | Rows = `meta.total`; "hours: 1.5" = `meta.totals.minutes` / 60; read time | Pass |
| Month, status in address | EMP | on | `month=`, `status=APPROVED` kept on reload; nothing matches said; every status drops `status=` | Pass |
| Summary first | EMP | on | 20 hours: summary focused, one link to Hours, nothing sent, reason kept | Pass |
| Band, sent once | EMP | on | 5 hours: "The HR manager also approves (outside the policy)" (2 h a day policy limit); one POST; totals 390 min = server | Pass |
| No deciding one's own | EMP | on | `GET /att/approvals` → 403 | Pass |
| Restricted role | AUD | on | No access, names `hr.overtime_request.create` | Pass |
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
