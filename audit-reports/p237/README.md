# P237 Mandatory Training Compliance

The registered route is `/training/compliance`, permission `hr.training.report` (DIR, HRMGR, PM, AUD, HSEE), flag `ff.hr.p0710`. Floorplan Report (two tabs). Source `src/client/modules/hr/ComplianceReportPage.jsx`.

Roles: HR, safety, project managers, directors and audit read the compliance and the cost of training; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p237-before-1280.png) | [After](p237-after-1280.png) |
| Tablet 768 × 1024 | [Before](p237-before-768.png) | [After](p237-after-768.png) |
| Phone 360 × 740 | [Before](p237-before-360.png) | [After](p237-after-360.png) |

Baseline at `c10971f1` as HRMGR (six people need working at height; Asha compliant). Before, the page did not take part in the area's 44 px rules (`hr-cls`), so its buttons and links were under 44 px. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the site, course, status, period and tab lost on reload; the figures did not show who they count; the CSV headings in English only; no read time.

## Hooks and services traced

- `useQuery([trn, compliance, filters])` → `GET /hr/training/compliance?site=&course=&status=`; `useQuery([trn, costs, from, to])` → `GET /hr/training/costs?from=&to=`.

## Changes (no role or business effect)

- The tab (`tab=`) and the filters (`site`, `course`, `status`, `from`, `to`; exported `complianceOf`) in the address, kept on reload.
- Each figure is a button (`cp-tile-<k>`, `aria-pressed`) showing the people it counts; "Read on …" on both tabs; CSV headings in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/trn-pages.spec.js`, FR-77)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Figures = server | HRMGR | on | Required, compliant, due, overdue, not done = `GET /hr/training/compliance` | Pass |
| A figure shows its people | HRMGR | on | Not done: 5 rows; `status=` in the address | Pass |
| Filters, tab, period kept | HRMGR | on | Reload keeps them; cost = `GET /hr/training/costs` | Pass |
| India time | HRMGR | on | Read time in India time | Pass |
| Reader | AUD | on | Same figures | Pass |
| Restricted role | SE | on | No access, names `hr.training.report` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date, time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/trn-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (the KPI created by one HR user is activated by another; a letter is approved before HR issues it, FR-71; readers see the calendar, the matrix and the compliance without actions, FR-73/FR-76/FR-77); own data only (an employee sees their own letters, training and performance, and their own row of the skill matrix is not offered for an assessment, FR-76); totals equal to the server's (calendar, seats, certificate count, matrix totals, compliance figures, KPI score); a change made meanwhile refused (a session move sends its `version`, FR-73); timezone (India time read stamps on every page, session times and history in India time). Not exercised by these pages: the review approval chain and the performance letter (P241 onwards, `e2e/performance.spec.js` AC-01), the QR sign-in through the phone camera (only the code, FR-78).

Other checks (same run for P231–P240):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030; no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now complete for `trn` and `prf`), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit now recognises the `trnSeed` fixture) and the secret scan pass;
- unit tests `training` (with the new "an employee lists certificate types and records their own" case), `ess`, `performance`, `ui-v3`, `telugu-pack59` and the i18n tests: 39 of 39 pass (the full unit suite was not run here: it takes over 25 minutes; CI runs it);
- E2E `trn-pages` (FR-71 to FR-80): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `training`, `performance` and `ess` on desktop (3 passed) and mobile (3 passed); `hr-pages`, `hr-deploy-pages`, `hr-recruit-pages`, `att-pages`, `leave-pages`, `labour-pages`, `partner-pages` and `item-rate-pages` on desktop (70 passed) — they share `hr-pages.css` and the list report's row menu;
- the visual baselines of the ten routes: 33 light, dark and high-contrast images regenerated (their no-access state had been recorded under another role and wrapped differently), then the re-run passes.
- Seed: `e2e/hr-seed.js` `trnSeed` (the leave company with a safety engineer; letters of Asha and Bhanu; courses, certificate types and skills; an approved session with two nominees and a draft; Asha's verified card and Bhanu's expired licence; Asha assessed in Shuttering; the KPI "Tasks on time", the cycle opened and last month computed).

Commit: `a7449b7d`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P241 onwards.
