# P219 Leave Types & Rules

The registered route is `/leave/types`, permission `lv.type.view` (HRMGR, AUD, PAY), flag `ff.hr.p0707`. Floorplan Form. Source `LeaveTypesPage.jsx`.

Roles: HR changes the types (`lv.type.edit`, audited, versioned); payroll and audit read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p219-before-1280.png) | [After](p219-after-1280.png) |
| Tablet 768 × 1024 | [Before](p219-before-768.png) | [After](p219-after-768.png) |
| Phone 360 × 740 | [Before](p219-before-360.png) | [After](p219-after-360.png) |

Baseline at `1df04437` as HRMGR with the eight standard types. No overflow, no axe finding at any size, before or after. Targets under 44 px: 9 at 1280, 9 at 768, 1 at 360 before; 0, 0 and 0 after. Findings: Edit buttons and the link under 44 px (9 at 1280); payroll and audit shown New and Edit that the server refuses; the form sent unchecked (any number, any code), refusals in one line; the open type lost on reload; Save could be pressed twice; rule labels, accrual names and states in English only.

## Hooks and services traced

- `useQuery([lv, types-all])` → `GET /hr/leave/types`; `useSession()` (may edit).
- `POST /hr/leave/types`, `PATCH /hr/leave/types/:id` (with `version`).

## Changes (no role or business effect)

- The type open in the address (`edit=<code>` or `edit=new`), opened again on reload and Back.
- Exported `checkType`: a code of 2–10 capital letters, digits or _, a name, each number from 0 to its limit in half days, the carry-forward and encashment limits not above the quota; a summary (`lt-summary`) linked to each field with the server's refusals (a change made meanwhile by someone else included); what was typed stays; Save says it is working and cannot be pressed twice.
- Readers see the rules without New or Edit (no access added or removed: the server already refused them); "Types: n · read on …"; labels in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/leave-pages.spec.js`, FR-59)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Leave Types & Rules in the menu | Pass |
| Types = server | HRMGR | on | Rows and "Types: n" = `GET /hr/leave/types`; read time | Pass |
| Summary first | HRMGR | on | Code, name and quota 400 listed ("from 0 to 366"); link focuses the quota; nothing sent; code kept | Pass |
| Saved once | HRMGR | on | "Work from home day was saved"; one POST; `edit=` leaves | Pass |
| Open type in address | HRMGR | on | `edit=CL` opens CL on load | Pass |
| Conflicting version | HRMGR | on | Changed meanwhile by hr2: refused in the summary, 4 kept, server keeps 5 | Pass |
| Reader | PAY | on | Rows, no New, no Edit, `edit=CL` opens nothing | Pass |
| Restricted role | EMP | on | No access, names `lv.type.view` | Pass |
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
