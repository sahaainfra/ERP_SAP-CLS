# P222 Register Worker

The registered route is `/labour/workers/new`, permission `hr.worker.create` (HRMGR, SUBCO, WSUP, PM, CM), flag `ff.hr.p0708`. Floorplan Form. Source `RegisterWorkerPage.jsx`.

Roles: The supervisor, the subcontractor coordinator, the project and construction managers and HR register workers; the supervisor level then the HR manager (KYC) approve; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p222-before-1280.png) | [After](p222-after-1280.png) |
| Tablet 768 × 1024 | [Before](p222-before-768.png) | [After](p222-after-768.png) |
| Phone 360 × 740 | [Before](p222-before-360.png) | [After](p222-after-360.png) |

Baseline at `bcda6bdb` as SUBCO, empty form. No overflow at any size, before or after. Targets in the page under 44 px before: 1 at 1280, 1 at 768, 1 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the back link under 44 px; problems only from the server, in one line naming the field codes ("aadhaar: …"); Cancel left without asking; Save and Send shared one busy flag and label; the age texts in English only.

## Hooks and services traced

- `useQuery([lab, worker, id])` → `GET /hr/workers/:id` (a correction); `[lab, trades]` → `GET /hr/labour/trades`; `useFeatureFlag(ff.forms.pack09)` (the Indian ID fields); lookup `mdm/labour-contractors`.
- `POST /hr/workers` (save or send), `PATCH /hr/workers/:id` (with `version`), `POST /hr/workers/:id/submit`, then the worker page.

## Changes (no role or business effect)

- Exported `checkWorker`: a name, a date of birth of somebody 18 or over, the ID number (12 digits; needed on a new registration), a mobile of 10 digits from 6 to 9, the contractor, the account, ESIC and emergency number in their shape; every problem in a summary (`rw-summary`) linked to its field (`rw-f-*` ids), with the server's refusals (an ID registered already); what was typed stays.
- Save and Send each say they are working and cannot be pressed twice; Cancel with something typed asks first; the age texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-62)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | SUBCO | on | Register Worker in the menu | Pass |
| Summary first | SUBCO | on | Name, date of birth, ID and contractor listed; summary focused; link focuses the date; nothing sent | Pass |
| Under 18 | SUBCO | on | 16 years: "nobody under 18", Send disabled | Pass |
| Server refusal kept | SUBCO | on | ID of Ramesh: "This ID is registered already as LW-…"; one POST; name and state kept | Pass |
| Cancel asks | SUBCO | on | "Leave without saving what you typed?" dismissed: page stays | Pass |
| Sent once | SUBCO | on | Pressed twice: one POST, "Sent for approval", `sent=1` leaves the address, ID masked | Pass |
| Restricted role | SE | on | No access, names `hr.worker.create` | Pass |
| Three sizes | SUBCO | on | No overflow, 44 px, no axe | Pass |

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
