# P251 Claim Approvals

The registered route is `/expenses/approvals`, permission `hr.claim.approve` (every internal role and EMP (not GUARD) (a manager decides their team's, accounts pass and pay)), flag `ff.hr.p0712`. Floorplan List report (worklist). Source `src/client/modules/hr/ClaimApprovalsPage.jsx`.

Roles: A manager approves, returns or rejects the claims, advances and trips waiting for them; accounts pass approved claims for payment and record the payments of claims and advances; the guard has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p251-before-1280.png) | [After](p251-after-1280.png) |
| Tablet 768 × 1024 | [Before](p251-before-768.png) | [After](p251-after-768.png) |
| Phone 360 × 740 | [Before](p251-before-360.png) | [After](p251-after-360.png) |

Baseline at `1572dca6` as WSUP (Asha's claim, salary advance and trip waiting). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the kind shown was not kept; approving went at once with no question and a partial failure was not said per record; Return and Reject took the comment from a box beside its label; passing for payment had no question; the payment reference and the disbursement in browser prompts; actions could be pressed twice; no read time; the pages were not on the area's 44 px styles.

## Hooks and services traced

- `useQuery([exp, approvals])` → `GET /hr/expenses/approvals`.
- `POST /hr/expenses/approvals/bulk` (`{ taskIds, decision, comment }`; result `{ done, failed, results }`), `POST /hr/claims/:id/{pass,paid}`, `POST /hr/advances/:id/disburse`.

## Changes (no role or business effect)

- The kind shown (`kind=`, exported `approvalKindOf`) in the address, kept on reload and Back; each kind button with its count and `aria-pressed`; the records picked said ("x of y picked").
- Approving asks first, naming the records; Return and Reject ask their reason on the page (`ca-reason`); the records the server refused stay picked and are named with the reason; passing for payment asks first; the payment reference of a claim or an advance is asked on the page (`ca-pay`); one action at a time; "Read on …"; the links only to pages the role may open; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/ex-pages.spec.js`, FR-91)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Counts = server | WSUP | on | All, claim, advance and travel counts and rows = `GET /hr/expenses/approvals` | Pass |
| Kind in address | WSUP | on | `kind=advance` kept on reload; All drops it | Pass |
| Return reason | WSUP | on | Three letters: said, nothing sent, text kept | Pass |
| Approve asks | WSUP | on | Dismissed: nothing sent; accepted: one POST, "1 decided.", the row gone | Pass |
| Pass and pay | ACCMGR | on | Pass asked; reference too short said on the page; recorded; the claim is PAID on the server | Pass |
| Restricted role | GUARD | on | No access, names `hr.claim.approve` | Pass |
| Three sizes | WSUP | on | No overflow, 44 px, no axe | Pass |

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
