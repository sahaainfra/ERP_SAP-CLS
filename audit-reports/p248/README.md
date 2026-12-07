# P248 Expense Claim

The registered route is `/expenses/claim`, permission `hr.claim.view` (every internal role and EMP (not GUARD)), flag `ff.hr.p0712`. Floorplan Form (with lines). Source `src/client/modules/hr/ClaimPage.jsx`.

Roles: The employee writes, sends, withdraws and deletes their own claim; the manager approves; accounts pass it for payment and record the payment; actions come from the server (`can.*`).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p248-before-1280.png) | [After](p248-after-1280.png) |
| Tablet 768 × 1024 | [Before](p248-before-768.png) | [After](p248-after-768.png) |
| Phone 360 × 740 | [Before](p248-before-360.png) | [After](p248-after-360.png) |

Baseline at `bcf953ee` as EMP on Asha's draft claim (local conveyance 180). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the lines table squeezed into one column with Add a line, the totals and the buttons in narrow cells (desktop); problems only from the server in one line, without saying which line; a delete and passing for payment with no question; the withdrawal, cancellation and payment reference in browser prompts; the history in UTC; no read time.

## Hooks and services traced

- `useQuery([exp, claim, id])` → `GET /hr/claims/:id`; `GET /hr/claims/:id/history`; `POST /hr/claims/preview`.
- `POST /hr/claims`, `PATCH /hr/claims/:id`, `POST /hr/claims/:id/{submit,withdraw,cancel,pass,paid}`, `DELETE /hr/claims/:id`.

## Changes (no role or business effect)

- Exported `checkClaim` and `lineId`; a summary (`cl-summary`) that names the line ("Line 1 · Description") and links to the field (`cl-l{i}-{k}`, `cl-f-*`) with the server's refusals; what was typed stays.
- Deleting and passing for payment ask first; withdraw, cancel and the payment reference are asked on the page (`cl-reason`); one action at a time; the history in India time; "Read on …"; the lines, totals and actions take the full width; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/pp-pages.spec.js`, FR-88)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Totals = server | EMP | on | Lines and total = `GET /hr/claims/:id` | Pass |
| Summary names the line | EMP | on | Short purpose, no description: listed with "Line 1 ·"; link focuses the field; nothing sent; values kept | Pass |
| Delete asks | EMP | on | Dismissed: nothing sent | Pass |
| Withdraw reason | EMP | on | Too short: said, nothing sent; valid: withdrawn | Pass |
| India time | EMP | on | Read time and history | Pass |
| Restricted role | GUARD | on | No access, names `hr.claim.view` | Pass |
| Three sizes | EMP | on | No overflow, 44 px, no axe | Pass |

Timezone: every date, time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form and the history lines' form.

Module invariants covered by `e2e/pp-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (a KPI saved by one HR user is activated by another, FR-86; the manager returns or reviews what the employee sent, FR-82/FR-83); own data only (an employee sees their own goals, review, feedback, claims, advances and trips; the employee's list of reviews holds one row, FR-84); totals equal to the server's (team figures, weight left, ratings, review count, claim total, advance amount); one open salary advance at a time (the server's refusal shown in the summary with the values kept, FR-90); a travel advance not above the estimated cost (refused on the page, FR-89); timezone (India time read stamps on every page, notes and histories in India time). Not exercised by these pages: calibration, the approval of the final rating and the appraisal letter (`e2e/performance.spec.js`), the claim approvals, passing for payment and the advance's payment (`e2e/expenses.spec.js`).

Known gap, not changed (server scope, outside a CLS pass): the person lookup of Feedback (`hr/employees`) follows the viewer's employee scope, so an employee without a team finds nobody to recognise although the server accepts a recognition to anybody; FR-85 sends the note as the supervisor. To decide: a recognition-wide lookup.

Other checks (same run for P241–P250):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline lowered from 1 030; no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now complete for `prf` and `exp`), hard-coded text (785, unchanged), route check, E2E isolation (0 shared writers; the audit now recognises the `perfSeed` fixture) and the secret scan pass;
- unit tests `expenses` and the i18n lint: 7 of 7 pass (no server change in this batch; the full unit suite runs in CI);
- E2E `pp-pages` (FR-81 to FR-90): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `performance`, `expenses`, `ess` and `training` on desktop and mobile, with `trn-pages` on desktop (18 passed); `hr-pages`, `att-pages` and `labour-pages` on desktop (23 passed); `leave-pages`, `hr-deploy-pages`, `hr-recruit-pages`, `partner-pages`, `item-rate-pages` and `statutory-pages` on desktop (52 passed): they share `hr-pages.css` and the list report;
- the visual baselines of the ten routes: 33 light, dark and high-contrast images regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/hr-seed.js` `perfSeed` (on top of `trnSeed`: Asha's proposed and draft goals; the reviews made for the cycle, Asha's self-review sent so her review waits for the supervisor; a recognition from the supervisor; Asha's sent and draft claims, her open salary advance, her sent trip and Bhanu's draft trip).
- Layout fix in `hr-pages.css` (all pages of the area): a table, a row of actions, a set of figures or a list inside a field grid takes the full width; the claim's lines were squeezed into one column with Add a line, the totals and the buttons in narrow cells (visible in the P248 baseline).

Commit: `daedd7db`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P251 onwards.
