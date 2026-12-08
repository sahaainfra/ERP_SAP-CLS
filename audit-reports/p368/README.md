# P368 Schedules

The registered route is `/plan/schedules`, permission `plan.schedule.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1301`. Floorplan List report (audit: Migrated). Source `src/client/modules/plan/SchedulesPage.jsx`.

Roles: The planner creates schedules; project controls approve them; others read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p368-before-1280.png) | [After](p368-after-1280.png) |
| Tablet 768 × 1024 | [Before](p368-before-768.png) | [After](p368-after-768.png) |
| Phone 360 × 740 | [Before](p368-before-360.png) | [After](p368-after-360.png) |

Baseline at `e66d5179` as PLAN (synthetic `planPagesSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list state lost on reload; the project of the link not carried into a new schedule; the new schedule sent with no check; a project without a calendar in force not said; on a phone the cards were unnamed links (card fields as objects); calendars a button that navigated.

## Hooks and services traced

- `GET /plan/schedules` (search, sort, page, `filter[...]`).
- `GET /plan/projects`, `/plan/options?projectId=`.
- `POST /plan/schedules`.

## Changes (no role or business effect)

- The list state in the address; the project of the link kept for a new schedule.
- The new schedule checked before sending (`checkSchedule`) with a linked summary (`ps-error`), the values kept; a project without a calendar in force says so with the calendars linked (`ps-nocal`).
- The phone cards show the number, name, project, status and finish; calendars a link; 44 px targets.

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-208)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's schedules | PLAN | on | Tower A working schedule listed | Pass |
| New schedule | PLAN | on | The project of the link chosen | Pass |
| Name of 2 | PLAN | on | Summary; nothing sent; value kept | Pass |
| Restricted role | BD | on | No access, names `plan.schedule.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; the dates, floats and critical path from the server's CPM pass; on a phone the activities are an accessible table with row headers and a pager; no native Primavera (XER) or MS Project exchange is claimed. Edits are sent with the version read; India time.

Other checks (same run for P351–P370):
- eslint, the typecheck, the design-literal ratchet (1 009 lengths, unchanged), the page audit (up to date), route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for every new text: 20 engineering, 58 budget and 41 planning keys), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `lettersSeed`, `budPagesSeed` and `planPagesSeed`) and the secret scan pass;
- unit tests `tests/w06-cls-checks.test.js` (letters, acknowledgements, time bars; budget lines, adjustments, phasing, generation, changes, check settings, department budgets and spreads, allocation rules and runs; schedules, activities, links, progress, bulk edits and generation): 12 passed. Full unit run: 2 141 tests, 2 124 passed, 17 skipped (PostgreSQL not available), 0 failed;
- E2E `w06-pages` (FR-191 to FR-210): 20 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `engg`, `rfi`, `letters`, `epc`, `engg-docs-pages`, `budget`, `budget-changes`, `budget-check`, `dept-budget`, `plan`, `plan-baselines`, `plan-delays`, `plan-gantt` and `plan-lookahead`: 31 passed on desktop;
- the visual baselines of the twenty routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/w06-pages-seed.js` — `lettersSeed` (on `enggDocsSeed`: an overdue inward instruction, its outward draft reply, a time bar with 8 days left, the vendor document received); `budPagesSeed` (Alpha towers with budget v1 approved by the chain and a draft revision, a PO of 1,00,000 and a GRN of 40,000, a check setting in force and one waiting; Beta bridge without a budget; the HR department budget of 1,80,000 approved, 18,500 posted, an overhead rule in force); `planPagesSeed` (Tower A, a six-day calendar in force, the working schedule with the RCC floor cycle for three floors calculated).
- Regression specs updated: `budget`, `budget-changes`, `budget-check`, `dept-budget`, `letters`, `plan` and `epc` accept the new confirmations; `budget` and `dept-budget` give the revision's reason on the page instead of a browser prompt.

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P369.
