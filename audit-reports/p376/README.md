# P376 Baselines

The registered route is `/plan/baselines`, permission `plan.baseline.view`, menu: yes (Planning & Scheduling), flag `ff.plan.p1303`. Floorplan List report (audit: Migrated). Source `src/client/modules/plan/BaselinesPage.jsx`.

Roles: The planner freezes, submits and amends baselines; the project manager and project director approve; project controls read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p376-before-1280.png) | [After](p376-after-1280.png) |
| Tablet 768 × 1024 | [Before](p376-before-768.png) | [After](p376-after-768.png) |
| Phone 360 × 740 | [Before](p376-before-360.png) | [After](p376-after-360.png) |

Baseline at `c5b01951` as PLAN (synthetic `planToolsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list took the page down when a baseline was current (a yes/no column; the before images were taken with that one-line fix in place so the page could be shown); the list state lost on reload; phone cards unnamed; submit and delete on one click; withdraw and cancel asked in a browser prompt; edit and amend sent with no check; print and exchange files failing silently.

## Hooks and services traced

- `GET /plan/baselines` (search, sort, page, `filter[...]`).
- `GET /plan/baselines/{id}`, `/history`.
- `POST /plan/baselines`, `PATCH /plan/baselines/{id}` (with `rowVersion`).
- `POST /plan/baselines/{id}/{submit|withdraw|cancel|amend}`.
- `DELETE /plan/baselines/{id}`.
- `GET /plan/baselines/{id}/print` and `/exchange?format={msp|p6|xer}` (through `fetchPlanFile`).

## Changes (no role or business effect)

- A yes/no cell shows ✓ (`ListReport`); the list state in the address with named phone cards.
- One baseline in the address (`id`) with “Read on … at …” (`bl-asof`) and history in India time.
- New, edit and amend checked (`checkBaseline`, `bl-error`, `bl-edit-error`, `bl-amend-error`); submit and delete asked first; withdraw and cancel take their reason on the page (`bl-reason-panel`).
- Variance a link; print and the three exchange files with working labels; tables with row headers; 44 px targets.

## Acceptance checks (`e2e/w06-plan-tools.spec.js`, FR-216)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's list | PLAN | on | Contract programme listed | Pass |
| New with no name | PLAN | on | Summary; nothing sent | Pass |
| One baseline | PLAN | on | India time, variance a link, kept on reload | Pass |
| Restricted role | BD | on | No access, names `plan.baseline.view` | Pass |
| Three sizes | PLAN | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PLAN (all through the server's own routes, rules unchanged): a dependency that closes a loop is refused by the server with its path; lag and durations in working days on the schedule's calendar with its holidays; resource loading, baseline variance, the dates, floats and critical path from the server's CPM pass; on a phone the Gantt opens as an accessible table with row headers (`pgt-table`); exchange files are only those the server reads and writes (MS Project XML, Primavera P6 XML and XER), nothing more is claimed. Edits are sent with the version read; India time.

Other checks (same run for P371–P380):
- eslint, the typecheck, the design-literal ratchet (982 lengths, lowered from 1 009), the page audit, route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for each of the 58 new planning texts), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `planToolsSeed`) and the secret scan pass;
- unit tests `tests/w06b-plan-checks.test.js` (Gantt activities and links, capacity, import file, baselines, quality limits, constraints, weekly plans and records, threshold, window): 8 passed; the full unit suite runs in CI on the pull request;
- E2E `w06-plan-tools` (FR-211 to FR-220): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `plan.spec.js`, `plan-gantt.spec.js`, `plan-baselines.spec.js`, `plan-lookahead.spec.js` and `plan-delays.spec.js`: 5 passed (updated to accept the questions now asked first and to give the constraint's reason on the page).

Commit: `eb3e7b06` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P377.
