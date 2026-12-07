# P258 Grievances

The registered route is `/grievances`, permission `hr.grievance.view` (every internal role and EMP (not GUARD) (own, or all for the officers)), flag `ff.hr.p0713`. Floorplan List report (with tracking). Source `src/client/modules/hr/GrievancesPage.jsx`.

Roles: A person sees what they raised, the grievance officers all; anybody follows an anonymous grievance with its tracking code, accepts the resolution or reopens it; the guard has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p258-before-1280.png) | [After](p258-after-1280.png) |
| Tablet 768 × 1024 | [Before](p258-before-768.png) | [After](p258-after-768.png) |
| Phone 360 × 740 | [Before](p258-before-360.png) | [After](p258-after-360.png) |

Baseline at `1572dca6` as HRMGR (Asha's sent grievance and her draft). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the search, sort and page lost on reload and on Back from a grievance; a wrong tracking code sent to the server; accepting with no question; the reopening's reason in an optional box; notes dated in UTC.

## Hooks and services traced

- `ListReport` → `GET /hr/grievances` (rows, `meta.total`).
- `GET /hr/grievances/track?code=`, `POST /hr/grievances/track/respond`.

## Changes (no role or business effect)

- The list in address mode, kept on reload and Back; the tracking code is never put in the address (it is the only key to an anonymous grievance).
- Exported `checkTrackingCode` (12 letters A–F and digits); a wrong code said in a summary (`gl-summary`) before anything is asked, the value kept; accepting asks first; reopening asks its reason on the page (`gl-reason`); one answer at a time; notes in India time; the links by permission; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/ex-pages.spec.js`, FR-98)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Count and rows = `meta.total` | Pass |
| Search in address | HRMGR | on | `q=Overtime` kept on reload; Back from the grievance keeps it | Pass |
| Wrong code | EMP | on | "ABC": said; no request; value kept | Pass |
| Tracked | EMP | on | Notes in India time, the resolution; the code not in the address | Pass |
| Accept asks, reopen reason | EMP | on | Accept dismissed: nothing; short reason said; valid: reopened | Pass |
| Restricted role | GUARD | on | No access, names `hr.grievance.view` | Pass |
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
