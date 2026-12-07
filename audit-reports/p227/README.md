# P227 Print Labour ID Cards

The registered route is `/labour/cards`, permission `hr.worker.print` (HRMGR, SUBCO, WSUP, PM, CM, DIR), flag `ff.hr.p0708`. Floorplan Report. Source `PrintCardsPage.jsx`.

Roles: Those with `hr.worker.print` make the cards of approved, working workers; a reissue stops the old card; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p227-before-1280.png) | [After](p227-after-1280.png) |
| Tablet 768 × 1024 | [Before](p227-before-768.png) | [After](p227-after-768.png) |
| Phone 360 × 740 | [Before](p227-before-360.png) | [After](p227-after-360.png) |

Baseline at `bcda6bdb` as HRMGR with three approved workers. No overflow at any size, before or after. Targets in the page under 44 px before: 1 at 1280, 1 at 768, 1 at 360; none after (the E2E checks every target and runs axe at the three sizes). Findings: the link under the page under 44 px; the contractor lost on reload; no count of the workers; a reissue (which stops the old cards working) made with no question; the button and card labels in English only; no read time.

## Hooks and services traced

- `useQuery([lab, cardlist, contractorId])` → `GET /hr/workers?pageSize=100&filter[status]=APPROVED&filter[workerStatus]=ACTIVE&filter[contractorId]=`; lookup `mdm/labour-contractors`.
- `POST /hr/workers/cards` (ids, reissue); the browser's print.

## Changes (no role or business effect)

- The contractor (`contractor=`) and the workers picked (`ids=`) in the address, kept on reload.
- "Approved workers: n · picked: m · read on …"; a reissue asks first; making the cards says it is working and cannot be pressed twice.
- Labels in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/labour-pages.spec.js`, FR-67)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Print Labour ID Cards in the menu | Pass |
| Workers = server | HRMGR | on | 3 rows = `meta.total`; read time | Pass |
| Contractor, ids in address | HRMGR | on | `contractor=` Shiv: 2 rows; the pick in `ids=`; both kept on reload | Pass |
| Made once | HRMGR | on | Pressed twice: one POST, one card with its QR | Pass |
| Reissue asks | HRMGR | on | No: nothing sent; yes: "card 2" | Pass |
| Restricted role | SE | on | No access, names `hr.worker.print` | Pass |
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
