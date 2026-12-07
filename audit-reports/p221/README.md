# P221 Workers Register

The registered route is `/labour/workers`, permission `hr.worker.view` (HRMGR, SUBCO, WSUP, PM, CM, COMMGR, SE, HSEE, HSEO, DIR, AUD, PAY), flag `ff.hr.p0708`. Floorplan List report. Source `WorkersPage.jsx`.

Roles: Each user sees the workers they registered or those deployed to the sites their role reaches (HR, safety, audit, payroll and directors see all); Register worker only with `hr.worker.create`; employees have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p221-before-1280.png) | [After](p221-after-1280.png) |
| Tablet 768 × 1024 | [Before](p221-before-768.png) | [After](p221-after-768.png) |
| Phone 360 × 740 | [Before](p221-before-360.png) | [After](p221-after-360.png) |

Baseline at `bcda6bdb` as HRMGR with five workers (three approved, one waiting, one draft) of two contractors. No overflow at any size, before or after. Targets in the page under 44 px before: 12 or more at 1280, 12 or more at 768, 3 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the list's own controls (Save view, the sort arrows) and the three links under the page under 44 px; the search, sort, page and filters not in the address (lost on reload and on Back from a worker); the Register worker label and the empty texts in English only.

## Hooks and services traced

- `ListReport` `hr.workers` → `GET /ui/lists/hr.workers` (columns, views), `GET /hr/workers` (rows, `meta.total`); export `GET /hr/workers/export`; `useSession()` (Register worker, Print cards).

## Changes (no role or business effect)

- The list in address mode: search, sort, page, size and filters in the address (a reload, a shared link or Back from a worker opens the same rows; the export takes the same filters).
- Register worker only for those who may register (unchanged); its label and the empty texts in en, hi and te; 44 px targets for the list controls and the links (`hr-cls`, `hr-links`).

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-61)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Workers Register in the menu | Pass |
| Count = server | HRMGR | on | "(5)" = `meta.total`; 5 rows | Pass |
| Search in address | HRMGR | on | `q=Ramesh` = server count; kept on reload | Pass |
| Back from a worker | HRMGR | on | Row opens the worker; Back returns to `q=Ramesh` with the same row | Pass |
| Nothing matched | HRMGR | on | "no … match" | Pass |
| Reader | SE | on | List shown, no Register worker | Pass |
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
