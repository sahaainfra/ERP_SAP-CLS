# P374 Programme Print

The registered route is `/plan/programme`, permission `plan.schedule.print`, menu: yes (Planning & Scheduling), flag `ff.plan.p1302`. Floorplan Form (audit: Migrated). Source `src/client/modules/plan/ProgrammePage.jsx`.

Roles: The planner prints the programme for meetings and the client; project controls print it too.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p374-before-1280.png) | [After](p374-after-1280.png) |
| Tablet 768 × 1024 | [Before](p374-before-768.png) | [After](p374-after-768.png) |
| Phone 360 × 740 | [Before](p374-before-360.png) | [After](p374-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the paper, scale, filter and window lost on reload; a window ending before it starts sent; the files (PDF, SVG, PNG) failing silently; the Gantt a button that navigated; the preview sized with inline styles.

## Hooks and services traced

- `GET /plan/schedules/{id}/programme?format={pdf|svg|png}` (through `fetchPlanFile`).

## Changes (no role or business effect)

- The paper, scale, filter, WBS, window and links in the address with only allowed values read back.
- The window checked (`checkWindow`, `pr-error`) before a file is asked for.
- Each file with its own working label and a note; the Gantt a link; the preview through a class (`pl-preview`); “Read on … at …” (`pr-asof`); 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-214)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's preview | PLAN | on | India time, the Gantt a link | Pass |
| Paper in the address | PLAN | on | A1 kept on reload | Pass |
| From after to | PLAN | on | Summary | Pass |
| Restricted role | BD | on | No access, names `plan.schedule.print` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P375.
