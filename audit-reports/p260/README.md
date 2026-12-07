# P260 Grievance

The registered route is `/grievances/grievance`, permission `hr.grievance.view` (every internal role and EMP (not GUARD) (hidden from the menu: opened from Grievances or a link)), flag `ff.hr.p0713`. Floorplan Form (object page). Source `src/client/modules/hr/GrievancePage.jsx`.

Roles: The officer assigns, writes notes (shared or internal), resolves or closes it as not a grievance; the complainant accepts the resolution, reopens it or withdraws it; actions come from the server (`can.*`).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p260-before-1280.png) | [After](p260-after-1280.png) |
| Tablet 768 × 1024 | [Before](p260-before-768.png) | [After](p260-after-768.png) |
| Phone 360 × 740 | [Before](p260-before-360.png) | [After](p260-after-360.png) |

Baseline at `1572dca6` as HRMGR on Asha's sent grievance. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: one shared text box for the note, the resolution, the rejection, the reopening and the withdrawal; accepting and sending with no question; the assignment sent unchecked; refusals in one line; notes in UTC; no read time.

## Hooks and services traced

- `useQuery([ext, grievance, id])` → `GET /hr/grievances/:id`.
- `POST /hr/grievances/:id/{note,assign,resolve,reject,respond,withdraw,submit}`.

## Changes (no role or business effect)

- Each action asks for its own text on the page (`gv-reason`: the resolution, why it is not a grievance, why it is reopened or withdrawn); the note keeps its own box.
- Exported `checkGrievanceInput` (a note of 3, an officer of 2); a summary (`gv-summary`) linked to the field, the text kept; accepting the resolution and sending a draft ask first; one action at a time, the button saying it is working; notes and "Read on …" in India time; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/ex-pages.spec.js`, FR-100)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Direct link only | HRMGR | on | Not in the menu; reached from the Grievances row (FR-98) | Pass |
| Summary first | HRMGR | on | "ok": said; nothing sent; text kept; valid: noted in India time | Pass |
| Officer | HRMGR | on | One letter: said, nothing sent | Pass |
| Resolution on the page | HRMGR | on | Too short: said; valid: RESOLVED with the text | Pass |
| Accept asks | EMP | on | Dismissed: still RESOLVED; accepted: CLOSED | Pass |
| Send asks | EMP | on | The draft sent after the question: SUBMITTED | Pass |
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
