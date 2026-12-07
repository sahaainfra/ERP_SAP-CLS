# P257 My Clearance Items

The registered route is `/exit/clearances`, permission `hr.clearance.view` (every internal role and EMP (not GUARD) (the clearances their department owns)), flag `ff.hr.p0713`. Floorplan Report (worklist). Source `src/client/modules/hr/ClearanceWorklistPage.jsx`.

Roles: Each department clears what it holds of a leaver (IT the account and laptop, stores the tools, accounts the advances…); HR waives one with a reason; the guard has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p257-before-1280.png) | [After](p257-after-1280.png) |
| Tablet 768 × 1024 | [Before](p257-before-768.png) | [After](p257-after-768.png) |
| Phone 360 × 740 | [Before](p257-before-360.png) | [After](p257-after-360.png) |

Baseline at `1572dca6` as ITADM (Bhanu's IT clearance, 15 days late). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no counts and nothing kept on reload; an amount to recover not checked; nothing said about changes not saved; waive in a browser prompt; saves could be pressed twice; no read time.

## Hooks and services traced

- `useQuery([ext, clearances])` → `GET /hr/clearances`.
- `PUT /hr/clearances/:id`, `POST /hr/clearances/:id/waive`.

## Changes (no role or business effect)

- The figures (all, late, due within three days, on time) are buttons (`cw-tile-*`, `aria-pressed`) that show the clearances they count; `tone=` in the address (exported `clearanceToneOf`), kept on reload and Back; what is shown said.
- Exported `checkClearance` (an amount from 0); a summary per clearance (`cw-summary`) linked to the field, the value kept; "changed here but not saved" said; one save at a time; the waiver's reason asked on the page (`cw-reason`); "Read on …"; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/ex-pages.spec.js`, FR-97)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts = server | ITADM | on | All and late = `GET /hr/clearances` | Pass |
| Figure shows its clearances | ITADM | on | `tone=RED` kept on reload; "Showing 1 of 1 clearances: Late." | Pass |
| Summary first | ITADM | on | -5: said; nothing sent; value kept; unsaved said | Pass |
| Saved once | ITADM | on | One PUT; "Clearance saved." | Pass |
| Restricted role | GUARD | on | No access, names `hr.clearance.view` | Pass |
| Three sizes | ITADM | on | No overflow, 44 px, no axe | Pass |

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
