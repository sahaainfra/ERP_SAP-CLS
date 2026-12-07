# P228 My HR

The registered route is `/my-hr`, permission `hr.ess.view` (every internal role and EMP (their own data)), flag `ff.hr.p0709`. Floorplan Report. Source `MyHrPage.jsx`.

Roles: Everyone with an employee record sees their own home; a manager also gets My team; external roles and the guard have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p228-before-1280.png) | [After](p228-after-1280.png) |
| Tablet 768 × 1024 | [Before](p228-before-768.png) | [After](p228-after-768.png) |
| Phone 360 × 740 | [Before](p228-before-360.png) | [After](p228-after-360.png) |

Baseline at `bcda6bdb` as EMP (Asha) with leave, a regularisation, an overtime claim and a profile change waiting. No overflow at any size, before or after. Targets in the page under 44 px before: 10 at 1280, 10 at 768, 11 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the waiting links and the doors under 44 px; no word of when the figures were read, no way to read them again; the Telugu text of the area missing (English shown).

## Hooks and services traced

- `useQuery([ess, home])` → `GET /hr/ess/home` (today, month, balances, pending, can, isManager).

## Changes (no role or business effect)

- "Read on …" with Refresh (a phone left open says how old its figures are).
- A Telugu file for the `ess` area (all of its texts, so My HR, My Attendance, Profile Change, Letters and My Team read in Telugu); new texts in en, hi and te; 44 px targets for the links and the doors.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-68)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | EMP | on | My HR in the menu | Pass |
| Figures = server | EMP | on | Month, balances and the four waiting counts = `GET /hr/ess/home`; "At work" | Pass |
| Read time, Refresh | EMP | on | Read on …; Refresh reads the home once more | Pass |
| A count opens its list | EMP | on | Leave in approval → My Leave | Pass |
| Manager's door | WSUP | on | My team shown (Asha and Bhanu report to him); not for Asha | Pass |
| Restricted role | GUARD | on | No access, names `hr.ess.view` | Pass |
| Three sizes | EMP | on | No overflow, 44 px, no axe | Pass |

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
