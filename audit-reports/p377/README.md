# P377 Variance & Quality

The registered route is `/plan/variance`, permission `plan.baseline.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1303`. Floorplan Form (audit: Migrated). Source `src/client/modules/plan/VariancePage.jsx`.

Roles: The planner and project controls compare the schedule with its baseline and check its quality.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p377-before-1280.png) | [After](p377-after-1280.png) |
| Tablet 768 × 1024 | [Before](p377-before-768.png) | [After](p377-after-768.png) |
| Phone 360 × 740 | [Before](p377-before-360.png) | [After](p377-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab, baseline, filters, sort and page lost on reload; quality limits out of range sent; the tables without row headers; exports failing silently; the pager without names.

## Hooks and services traced

- `GET /plan/baselines/project?projectId=`.
- `GET /plan/baselines/{id}/variance`.
- `GET /plan/schedules/{id}/quality`.
- exports through `fetchPlanFile`.

## Changes (no role or business effect)

- The tab, schedule, baseline, only, WBS, search, sort, page, limits and the check in the address.
- The quality limits checked as the server does (high float and long duration 1–2000 days, tolerance 0–100 %, `checkQualityLimits`, `q-error`).
- Row headers; a named pager (`var-prev`, `var-page`, `var-next`); “Read on … at …” on both tabs (`var-asof`, `q-asof`); exports with working labels; 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-217)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's variance | PLAN | on | India time, row headers | Pass |
| Quality tab in the address | PLAN | on | Kept on reload | Pass |
| Tolerance of 500 | PLAN | on | Summary | Pass |
| Restricted role | BD | on | No access, names `plan.baseline.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P378.
