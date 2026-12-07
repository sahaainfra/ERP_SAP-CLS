# P365 Department Budget

The registered route is `/bud/dept-budget`, permission `bud.dept_budget.view`, menu: no (reached from the department budget workbench), flag `ff.bud.p1204`. Floorplan Form (audit: Migrated, partly). Source `src/client/modules/bud/DeptBudgetPage.jsx`.

Roles: The preparer edits and submits; the head, the CFO and the director approve in the inbox.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p365-before-1280.png) | [After](p365-after-1280.png) |
| Tablet 768 × 1024 | [Before](p365-before-768.png) | [After](p365-after-768.png) |
| Phone 360 × 740 | [Before](p365-before-360.png) | [After](p365-after-360.png) |

Baseline at `e66d5179` as HRMGR (synthetic `budPagesSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; submit and delete sent on one click; withdraw, cancel and amend asked in a browser prompt; the editor and the spread sent with no check; the month cells sized with inline styles; history in UTC.

## Hooks and services traced

- `GET /bud/dept-budgets/{id}`, `/history`, `/compare`.
- `GET /bud/dept-options`.
- `POST /bud/dept-budgets/spread`.
- `POST /bud/dept-budgets`, `PATCH /bud/dept-budgets/{id}`.
- `POST /bud/dept-budgets/{id}/{submit|withdraw|cancel|amend}`.
- `DELETE /bud/dept-budgets/{id}`.
- `GET /bud/dept-budgets/{id}/print`.

## Changes (no role or business effect)

- The tab in the address; “Read on … at …” in India time (`dp-asof`).
- The editor (`checkDept`) and the spread (`checkSpread`) checked before sending with linked summaries, the values kept.
- Submit and delete asked first; withdraw, cancel and amend take their reason on the page (`dp-reason-panel`).
- The grid with row and column headers in a labelled region; budget vs actual a link; history in India time; 44 px targets. The shared `.table-scroll` now holds a visually hidden header label inside its scroll box (it widened the page by 1 793 px).

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-205)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Approved budget | HRMGR | on | Total 1,80,000, the server's; India time | Pass |
| Tab in the address | HRMGR | on | Kept on reload | Pass |
| Revision with no reason | HRMGR | on | Said on the page; no browser prompt | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-BUD (all through the server's own routes, rules unchanged): an approved budget is immutable (a revision is a new version, the approved one kept); posted and committed cost reconciled by the server (open commitment = ordered less received); the check thresholds and tolerances applied by the server at each stage; transfers balance to zero and a drawdown names its risk; S-curve and phasing totals equal the budget total; maker and checker kept apart in the approval chain; amounts in Indian grouping; India time.

Other checks (same run for P351–P370):
- eslint, the typecheck, the design-literal ratchet (1 009 lengths, unchanged), the page audit (up to date), route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for every new text: 20 engineering, 58 budget and 41 planning keys), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `lettersSeed`, `budPagesSeed` and `planPagesSeed`) and the secret scan pass;
- unit tests `tests/w06-cls-checks.test.js` (letters, acknowledgements, time bars; budget lines, adjustments, phasing, generation, changes, check settings, department budgets and spreads, allocation rules and runs; schedules, activities, links, progress, bulk edits and generation): 12 passed. Full unit run: 2 141 tests, 2 124 passed, 17 skipped (PostgreSQL not available), 0 failed;
- E2E `w06-pages` (FR-191 to FR-210): 20 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `engg`, `rfi`, `letters`, `epc`, `engg-docs-pages`, `budget`, `budget-changes`, `budget-check`, `dept-budget`, `plan`, `plan-baselines`, `plan-delays`, `plan-gantt` and `plan-lookahead`: 31 passed on desktop;
- the visual baselines of the twenty routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/w06-pages-seed.js` — `lettersSeed` (on `enggDocsSeed`: an overdue inward instruction, its outward draft reply, a time bar with 8 days left, the vendor document received); `budPagesSeed` (Alpha towers with budget v1 approved by the chain and a draft revision, a PO of 1,00,000 and a GRN of 40,000, a check setting in force and one waiting; Beta bridge without a budget; the HR department budget of 1,80,000 approved, 18,500 posted, an overhead rule in force); `planPagesSeed` (Tower A, a six-day calendar in force, the working schedule with the RCC floor cycle for three floors calculated).
- Regression specs updated: `budget`, `budget-changes`, `budget-check`, `dept-budget`, `letters`, `plan` and `epc` accept the new confirmations; `budget` and `dept-budget` give the revision's reason on the page instead of a browser prompt.

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P366.
