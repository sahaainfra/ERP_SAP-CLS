# P225 Contractor compliance

The registered route is `/labour/contractors/contractor`, permission `hr.worker.view` (as P221), flag `ff.hr.p0708`. Floorplan Form. Source `ContractorPage.jsx`.

Roles: HR, the subcontractor coordinator and the commercial manager change the compliance (`can.edit`, with `version`); others read it; employees have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p225-before-1280.png) | [After](p225-after-1280.png) |
| Tablet 768 × 1024 | [Before](p225-before-768.png) | [After](p225-after-768.png) |
| Phone 360 × 740 | [Before](p225-before-360.png) | [After](p225-after-360.png) |

Baseline at `bcda6bdb` as HRMGR on Shiv Labour Supply. No overflow at any size, before or after. Targets in the page under 44 px before: 1 at 1280, 1 at 768, 1 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the back link under 44 px; the form sent unchecked (a validity without a licence number, a part number of workers), refusals in one line; Save could be pressed twice; a reader saw disabled fields with no word why; no read time.

## Hooks and services traced

- `useQuery([lab, contractor, id])` → `GET /hr/labour/contractors/:id`; `useFlagOn(ff.mdm.p16608)` (the OSH Code label).
- `PUT /hr/labour/contractors/:id/compliance` (with `version`).

## Changes (no role or business effect)

- Exported `checkCompliance`: a validity needs the licence number, the most workers a whole number from 0, the dates dates; a summary (`cp-summary`) linked to each field with the server's refusals (a change saved meanwhile by somebody else); what was typed stays; Save says it is working and cannot be pressed twice.
- A reader is told who changes the compliance; "Read on …"; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-65)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Record = server | HRMGR | on | Licence and most workers = `GET /hr/labour/contractors/:id`; "Licence in force"; read time | Pass |
| Summary first | HRMGR | on | Licence number and "whole number" listed; link focuses the field; 2.5 kept; nothing sent | Pass |
| Changed meanwhile | HRMGR | on | hr2 saved 30: the page's save refused, typed values kept, server keeps 30 | Pass |
| Saved once | HRMGR | on | After reload, pressed twice: one PUT, "The compliance was saved.", 35 on the server | Pass |
| Reader | SE | on | Told who changes it; fields disabled; no Save | Pass |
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
