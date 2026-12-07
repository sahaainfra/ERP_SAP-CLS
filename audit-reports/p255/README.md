# P255 Separations

The registered route is `/exit/separations`, permission `hr.separation.view_all` (HRMGR, DIR, PAY and AUD), flag `ff.hr.p0713`. Floorplan List report (with the analysis). Source `src/client/modules/hr/SeparationsPage.jsx`.

Roles: HR sees every resignation and termination, starts a termination (the HR manager and the director approve it) and reads the exit-interview analysis; payroll and the auditor read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p255-before-1280.png) | [After](p255-after-1280.png) |
| Tablet 768 × 1024 | [Before](p255-before-768.png) | [After](p255-after-768.png) |
| Phone 360 × 740 | [Before](p255-before-360.png) | [After](p255-after-360.png) |

Baseline at `1572dca6` as HRMGR (Bhanu's accepted resignation). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the search, sort, page and filters lost on reload and on Back from a separation; the termination form not kept and sent unchecked with refusals in one line; sending had no question and could be pressed twice; closing a typed form lost it; no read time on the analysis.

## Hooks and services traced

- `ListReport` → `GET /hr/separations` (rows, `meta.total`); `GET /hr/separations/analytics`.
- `POST /hr/separations` (`type: TERMINATION`).

## Changes (no role or business effect)

- The list in address mode, kept on reload and Back; the open termination form (`new=1`) kept on reload.
- Exported `checkTermination` (person, reason of 5, the day given, a last day not before it); a summary (`sl-summary`) linked to each field with the server's refusals; what was typed stays; sending asks first (it ends the person's access once approved) and cannot be pressed twice; closing a typed form asks first.
- The analysis with "Read on …"; the links only to pages the role may open; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/ex-pages.spec.js`, FR-95)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Count and rows = `meta.total`; leavers = the analytics | Pass |
| Search in address | HRMGR | on | `q=Bhanu` kept on reload; Back from the separation keeps it | Pass |
| Form in address | HRMGR | on | `new=1` kept on reload | Pass |
| Summary first | HRMGR | on | No person, short reason: listed; nothing sent; text kept | Pass |
| Close asks | HRMGR | on | Dismissed: the form stays; accepted: closed, `new=` dropped | Pass |
| Restricted role | EMP | on | No access, names `hr.separation.view_all` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date, time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form and the note and history lines' form.

Module invariants covered by `e2e/ex-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (a policy saved by accounts is activated by the CFO, FR-93; the claim approved by the supervisor is passed and paid by accounts, FR-91); own data only (an employee sees their own resignation and grievances; IT sees the clearances its department owns, FR-97); totals equal to the server's (worklist counts, analysis total and lines, policy rows, separations and grievances counts, clearance counts, the full-and-final's pending claims); an anonymous grievance followed only by its code, never in the address (FR-98); timezone (India time read stamps on every page, notes and histories in India time). Not exercised by these pages: the termination's approval by the director, the release to payroll and the letters (`e2e/exit.spec.js`), the claim with a bill photo and the advance's recovery (`e2e/expenses.spec.js`).

Other checks (same run for P251–P260):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now complete for `sep` as well as `exp`), hard-coded text (785, unchanged), route check, E2E isolation (0 shared writers; the audit now recognises the `exitSeed` fixture) and the secret scan pass;
- E2E `ex-pages` (FR-91 to FR-100): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `exit`, `expenses`, `performance`, `ess`, `pp-pages`, `trn-pages`, `hr-pages`, `hr-deploy-pages`, `hr-recruit-pages`, `att-pages`, `leave-pages`, `labour-pages`, `statutory-pages` and `ex-pages`: 101 passed, 0 failed, 93 skipped (the page specs on mobile, by design); they share `hr-pages.css`, `HistoryList` and the list report;
- the visual baselines of the ten routes: 36 light, dark and high-contrast images regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/hr-seed.js` `exitSeed` (on top of `perfSeed`: accounts, CFO and IT users; a lodging policy for G3 made by accounts and activated by the CFO, a per diem left as a draft; Bhanu's claim of ₹ 600 approved through its chain; Bhanu's resignation accepted with six clearances, IT's 15 days late; Asha's sent grievance and her draft).
- Regression specs updated for the questions and reasons now asked on the page: `e2e/expenses.spec.js` (approvals and passing confirmed, the payment references typed in `ca-pay`) and `e2e/exit.spec.js` (sending, releasing and letters confirmed, waivers in `sp-reason`, the resolution in `gv-reason`; "all departments done" read from the waive buttons, since the items of a waived department still say Pending).
- Layout fix in `hr-pages.css` (all pages of the area): `hr-wide` for a checkbox, a hint or a message that spans a grid of fields and keeps its own box (`hr-full` is `display: contents`, which pulled the "Share with the complainant" checkbox away from its words).

Commit: `dd082a19`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P261 onwards.
