# P357 Budget Workbench

The registered route is `/bud/budget`, permission `bud.budget.view`, menu: no (reached from the budget versions), flag `ff.bud.p1201`. Floorplan Report (audit: Migrated, partly). Source `src/client/modules/bud/BudgetPage.jsx`.

Roles: The quantity surveyor and project controls add, adjust and phase lines; the approvers act in the inbox; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p357-before-1280.png) | [After](p357-after-1280.png) |
| Tablet 768 × 1024 | [Before](p357-before-768.png) | [After](p357-after-768.png) |
| Phone 360 × 740 | [Before](p357-before-360.png) | [After](p357-after-360.png) |

Baseline at `e66d5179` as PCMGR (synthetic `budPagesSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab and the view lost on reload; submit and delete sent on one click; withdraw, cancel, amend and removing a line asked in a browser prompt; adding, adjusting and phasing sent with no check; the history in UTC.

## Hooks and services traced

- `GET /bud/budgets/{id}`, `/views?by=`, `/phasing`, `/history`.
- `GET /bud/structure-options?projectId=`.
- `POST /bud/budgets/{id}/lines`.
- `PATCH /bud/lines/{id}`.
- `DELETE /bud/lines/{id}?reason=`.
- `POST /bud/budgets/{id}/phasing/generate`.
- `POST /bud/budgets/{id}/{submit|withdraw|cancel|amend}`.
- `DELETE /bud/budgets/{id}`.
- `GET /bud/budgets/{id}/print` (through `fetchBudFile`).

## Changes (no role or business effect)

- The tab (`useAddressTab`) and the view (`by`) in the address; “Read on … at …” in India time (`bd-asof`).
- Submit and delete asked first; withdraw, cancel, amend and line removal take their reason on the page (`bd-reason`).
- Adding (`checkAddLine`), adjusting (`checkAdjust`) and phasing (`checkPhasing`) checked before sending, each with its own linked summary, the values kept.
- The share bars and chart drawn with classes and tokens; history in India time (`BudHistory`); print through `fetchBudFile`; 44 px targets.

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-197)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Approved budget | PCMGR | on | The server's lines, India time | Pass |
| Tab in the address | PCMGR | on | Kept on reload | Pass |
| Revision with a reason of 2 | PCMGR | on | Said on the page; nothing sent; no browser prompt | Pass |
| Three sizes | PCMGR | on | No overflow, 44 px, no axe | Pass |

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

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P358.
