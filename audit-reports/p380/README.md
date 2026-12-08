# P380 Weekly Plans

The registered route is `/plan/weekly`, permission `plan.weekly_plan.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1304`. Floorplan List report (audit: Migrated). Source `src/client/modules/plan/WeeklyPage.jsx`.

Roles: The planner and site engineer commit the week's work and record it; the construction manager approves; PPC is reported.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p380-before-1280.png) | [After](p380-after-1280.png) |
| Tablet 768 × 1024 | [Before](p380-before-768.png) | [After](p380-after-768.png) |
| Phone 360 × 740 | [Before](p380-before-360.png) | [After](p380-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab, report window and project lost on reload; phone cards unnamed; a week not starting on Monday sent; submit, close, delete and recording on one click; withdraw, cancel and amend asked in a browser prompt; print and report exports failing silently.

## Hooks and services traced

- `GET /plan/weekly-plans` (search, sort, page).
- `GET /plan/weekly-plans/{id}`, `/history`, `/daily`.
- `POST /plan/weekly-plans`, `PATCH /plan/weekly-plans/{id}` (with `rowVersion`).
- `POST /plan/weekly-plans/{id}/{submit|close|record|withdraw|cancel|amend}`.
- `DELETE /plan/weekly-plans/{id}`.
- `GET /plan/ppc`.

## Changes (no role or business effect)

- The tab (`useAddressTab`), the report project and window in the address; “Read on … at …” (`wp-asof`, `ppc-asof`).
- New (`checkWeekly`, Monday start), edit and record (`checkRecord`) checked with linked summaries; submit, close, delete and record asked first; withdraw, cancel and amend take their reason on the page (`wp-reason`).
- The report window checked (`checkWindow`, `ppc-error`); print and exports with working labels; history in India time; 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-220)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's plans | PLAN | on | Draft plan listed | Pass |
| Submit | PLAN | on | Asked first; dismissed sends nothing | Pass |
| Report from after to | PLAN | on | Summary; kept in the address | Pass |
| Restricted role | BD | on | No access, names `plan.weekly_plan.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P381 onwards.
