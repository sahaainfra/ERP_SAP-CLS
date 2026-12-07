# P226 Wage Rates & Minimum Wages

The registered route is `/labour/wages`, permission `hr.worker.view` (as P221), flag `ff.hr.p0708`. Floorplan List report. Source `WageRatesPage.jsx`.

Roles: HR and the commercial manager keep the rates (`hr.worker.configure`; HR manager approves, the commercial manager too for a contract rate); others read; employees have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p226-before-1280.png) | [After](p226-after-1280.png) |
| Tablet 768 × 1024 | [Before](p226-before-768.png) | [After](p226-after-768.png) |
| Phone 360 × 740 | [Before](p226-before-360.png) | [After](p226-after-360.png) |

Baseline at `bcda6bdb` as HRMGR with the minimum wage of Bihar (skilled, 420 a day) approved. No overflow at any size, before or after. Targets in the page under 44 px before: 12 or more at 1280, 12 or more at 768, 3 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the Labour Code link, the list's own controls and the links under the page under 44 px; the list and the open form not in the address; the form sent unchecked, the minimum-wage refusal in one line; Save and Send could be pressed twice; "What to pay" without a trade answered 500 (server); the empty texts in English only.

## Hooks and services traced

- `ListReport` `hr.wage_rates` → `GET /hr/labour/wage-rates`; `useQuery([lab, applicable, what])` → `GET /hr/labour/wage-rates/applicable`; `[lab, trades]`; `useSession()`; `useFlagOn(ff.mdm.p16608)`.
- `POST /hr/labour/wage-rates` (save or send).

## Changes (no role or business effect)

- The list in address mode, and the open form of a new rate (`new=1`), kept on reload; the form only for those who keep the rates.
- Exported `checkWage`: the contractor of a contract rate, a state, a rate above 0, the day it starts; a summary (`wr-summary`) linked to each field with the server's refusals (below the minimum wage); what was typed stays; Save and Send say they are working and cannot be pressed twice.
- Server fix: "What to pay" without a trade bound `undefined` in SQLite and answered 500; it now answers (unit test added in `tests/labour.test.js`). Texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-66)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Wage Rates in the menu | Pass |
| Count = server | HRMGR | on | "(1)" = `meta.total` | Pass |
| Form in address | HRMGR | on | `new=1` kept on reload | Pass |
| Summary first | HRMGR | on | Contractor, state and rate listed; nothing sent | Pass |
| Minimum wage refusal | HRMGR | on | 300 against 420: "below the minimum wage of Bihar"; one POST; 300 and Bihar kept | Pass |
| Saved | HRMGR | on | 450: "was saved as a draft"; `new=` leaves; "(2)" | Pass |
| What to pay | HRMGR | on | Shiv, Bihar: the rate = the server's applicable rate | Pass |
| Reader | SE | on | Rows, no New rate, `new=1` opens nothing | Pass |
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
