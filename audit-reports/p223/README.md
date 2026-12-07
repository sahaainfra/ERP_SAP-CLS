# P223 Worker

The registered route is `/labour/workers/worker`, permission `hr.worker.view` (as P221), flag `ff.hr.p0708`. Floorplan Object page (form). Source `WorkerPage.jsx`.

Roles: The actions come from the server (`can.*`): the maker sends, withdraws, cancels, amends and deletes a draft; safety and HR record clearance and PPE; safety blacklists; printing needs `hr.worker.print`; readers see without actions.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p223-before-1280.png) | [After](p223-after-1280.png) |
| Tablet 768 × 1024 | [Before](p223-before-768.png) | [After](p223-after-768.png) |
| Phone 360 × 740 | [Before](p223-before-360.png) | [After](p223-after-360.png) |

Baseline at `bcda6bdb` as HRMGR on an approved, cleared worker. No overflow at any size, before or after. Targets in the page under 44 px before: 7 at 1280, 7 at 768, 8 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the back link, the six tabs and Print under 44 px; the tab lost on reload; no read time; a reason shorter than 5 characters left to the browser; a draft deleted at once with no question; actions could be pressed twice; "Sent for approval" stayed in the address; punches in UTC; the tabs, labels and notes in English only.

## Hooks and services traced

- `useQuery([lab, worker, id])` → `GET /hr/workers/:id` (details, clearance, deployments, punches, wage, history, `can`).
- `POST /hr/workers/:id/{submit,withdraw,cancel,amend,blacklist,unblacklist}`, `DELETE /hr/workers/:id`, `PUT /hr/workers/:id/{clearance,photo}`, `POST /hr/workers/:id/ppe`; print `GET /hr/workers/:id/print`.

## Changes (no role or business effect)

- The tab in the address (`tab=`), kept on reload and Back; "Read on …".
- Withdraw, cancel, amend and the blacklisting ask their reason on the page (5 characters said before anything is sent, the field focused); deleting a draft asks first; every action says it is working and cannot be pressed twice; "Sent for approval" is said once and `sent=` leaves the address.
- Punches in India time; tabs, field labels, statuses and notes in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-63)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Record = server | HRMGR | on | Code and masked ID = `GET /hr/workers/:id`; "Cleared for work"; read time | Pass |
| Tab in address | HRMGR | on | `tab=clearance` kept on reload; Details drops it | Pass |
| Reason on the page | SUBCO | on | "no": said, nothing sent; valid, pressed twice: one POST, "The registration was withdrawn." | Pass |
| Delete asks | SUBCO | on | No: nothing sent; yes: back to the register, the draft gone (404) | Pass |
| Sent said once | SUBCO | on | `sent=1`: note shown, leaves the address | Pass |
| Reader | AUD | on | The worker without a button or link to act | Pass |
| Restricted role | EMP | on | No access, names `hr.worker.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/labour-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (the registration's steps stay with the workflow; a reader sees a worker without actions, FR-63); evidence privacy (the ID number and the mobile stay masked on the worker page, FR-62/FR-63); register totals (My Attendance's paid, loss-of-pay, late and missing-punch figures equal the server's register for the month, FR-69); duplicate refused (an ID number registered already, FR-62; a second change of details while one waits, FR-70); a change made meanwhile refused (contractor compliance, FR-65); timezone (India time read stamps on every page, today's punch in India time on My Attendance, the worker's punches now in India time). Not exercised by these pages: permitted and declined location, accuracy tolerance, offline retry and duplicate punches (the punch pages, P203–P206, FR-43/FR-46), overnight shift (P201, FR-41), a changed roster (P199, FR-39) and the locked-period adjustment (P213, FR-53).

Other checks (same run for P221–P230):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, unchanged), the page audit (`--check` up to date), E2E isolation (0 shared writers; the audit now recognises the `labSeed` fixture as a company of its own) and the secret scan pass;
- unit tests `labour` (with the new "what to pay without a trade" case), `ess`, `employees`, `hr-lifecycle-thread`, `leave`, `attendance`, `attendance-register`, `list`, `list-api`, `ui-v3`, `telugu-pack59` and the i18n tests: 92 of 92 pass (the full unit suite was not run here: it takes over 25 minutes; CI runs it);
- E2E `labour-pages` (FR-61 to FR-70): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `labour`, `ess`, `register`, `attendance`, `leave` and `leave-pages` on desktop (16 passed), `labour` and `ess` on mobile (2 passed);
- the visual baselines: the 90 light, dark and high-contrast images of the ten routes still match (the suite's visual identity sees their empty and no-access states, within its 1% threshold); the suite's only difference was three stale images of Business Connectors at 360 px (taken under another role), regenerated, and the re-run passes.
- Seed: `e2e/hr-seed.js` `labSeed` (the leave company with a subcontractor coordinator, a safety engineer and a commercial manager; two labour contractors with licences; three approved workers, one waiting, one draft; the Bihar minimum wage approved; Asha's change of mobile waiting).

Commit: `ff6bd331`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P231 onwards.
