# P356 Budget Versions

The registered route is `/bud/budgets`, permission `bud.budget.view`, menu: yes (Project Budget), flag `ff.bud.p1201`. Floorplan List report (audit: Migrated). Source `src/client/modules/bud/BudgetsPage.jsx`.

Roles: Project controls and the quantity surveyor prepare budgets; the project manager and director approve; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p356-before-1280.png) | [After](p356-after-1280.png) |
| Tablet 768 × 1024 | [Before](p356-before-768.png) | [After](p356-after-768.png) |
| Phone 360 × 740 | [Before](p356-before-360.png) | [After](p356-after-360.png) |

Baseline at `e66d5179` as PCMGR (synthetic `budPagesSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the search, sort and filters lost on reload and on Back; on a phone each card a link with no name (the card fields were given as objects the list does not read); the generate, compare and ledger links under 44 px.

## Hooks and services traced

- `GET /bud/budgets` (search, sort, page, `filter[...]`).

## Changes (no role or business effect)

- The list state in the address (`ListReport address`).
- The phone cards show the budget number, project, version, status and total (named links).
- Generate, compare and the ledger as 44 px links.

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-196)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | PCMGR | on | The server's budgets | Pass |
| Search in the address | PCMGR | on | Kept on reload | Pass |
| Restricted role | BD | on | No access, names `bud.budget.view` | Pass |
| Three sizes | PCMGR | on | No overflow, 44 px, no axe (named card links) | Pass |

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

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P357.
