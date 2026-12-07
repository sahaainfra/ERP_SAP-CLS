# P216 Leave Approvals

The registered route is `/leave/approvals`, permission `hr.application.approve` (HRMGR, PM, CM, SE, WSUP, EMP), flag `ff.hr.p0707`. Floorplan List report (exception). Source `LeaveApprovalsPage.jsx`.

Roles: The reporting manager decides, the HR manager too for long or special leave; nobody decides their own (the workflow never gives it to them); readers without the right have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p216-before-1280.png) | [After](p216-after-1280.png) |
| Tablet 768 × 1024 | [Before](p216-before-768.png) | [After](p216-after-768.png) |
| Phone 360 × 740 | [Before](p216-before-360.png) | [After](p216-after-360.png) |

Baseline at `1df04437` as WSUP (Asha's and Bhanu's manager) with two applications waiting. No overflow, no axe finding at any size, before or after. Targets under 44 px: 2 at 1280, 2 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the two links under the page under 44 px; no type filter, nothing in the address; a rejection without a reason said only in a banner; a bulk decision with no question that could be pressed twice; no count or read time.

## Hooks and services traced

- `useQuery([lv, approvals])` → `GET /hr/leave/approvals` (with the team away).
- `POST /hr/leave/approvals/bulk`.

## Changes (no role or business effect)

- The leave type in the address (`type=`; exported `leaveTypeOf`), kept on reload and Back; "Waiting: n of m · read on …".
- A return or rejection without a reason is said at the note, which takes the focus; every decision asks first, says it is working and cannot be pressed twice; only rows still shown are decided.
- Texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-56)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | WSUP | on | Leave Approvals in the menu | Pass |
| Worklist = server | WSUP | on | 2 rows = `GET /hr/leave/approvals`; read time | Pass |
| Type in address | WSUP | on | `type=Casual leave` kept on reload | Pass |
| Reason first | WSUP | on | Reject without a note: said, focused, nothing sent | Pass |
| Asks first, once | WSUP | on | No: nothing sent; yes: "1 done", one POST; Asha's remains | Pass |
| Approver separation | EMP | on | Asha holds the right but never sees her own: page and API empty | Pass |
| Restricted role | AUD | on | No access, names `hr.application.approve` | Pass |
| Three sizes | WSUP | on | No overflow, 44 px, no axe | Pass |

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
