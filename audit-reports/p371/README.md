# P371 Critical Path & Float Report

The registered route is `/plan/critical`, permission `plan.schedule.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1301`. Floorplan Form (audit: Migrated). Source `src/client/modules/plan/CriticalPage.jsx`.

Roles: The planner and project controls read the critical chains and float; the site engineer reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p371-before-1280.png) | [After](p371-after-1280.png) |
| Tablet 768 × 1024 | [Before](p371-before-768.png) | [After](p371-after-768.png) |
| Phone 360 × 740 | [Before](p371-before-360.png) | [After](p371-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the schedule and threshold lost on reload; a threshold out of range sent and the old figures left with no word; the float bands drawn with inline widths and no count beside them; the tables without row headers or labelled regions; the export failing silently.

## Hooks and services traced

- `GET /plan/schedules/{id}/critical?near=`.
- `GET /plan/schedules/{id}/critical/export` (through `fetchPlanFile`).

## Changes (no role or business effect)

- The schedule and threshold in the address (`scheduleId`, `near`); “Read on … at …” in India time (`pc-asof`).
- The threshold checked (whole days 0–100, `checkNear`) before the report is read again, said in a linked summary (`pc-error`).
- The tables labelled regions with the activity code as the row header; each band's bar a token width (`--pl-share`) with its count and a name.
- The export says it is working and what went wrong (`pc-note`); 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-211)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's report | PLAN | on | Summary and critical table, India time | Pass |
| Threshold of 500 | PLAN | on | Summary; report not read again | Pass |
| Threshold in the address | PLAN | on | Kept on reload | Pass |
| Restricted role | BD | on | No access, names `plan.schedule.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P372.
