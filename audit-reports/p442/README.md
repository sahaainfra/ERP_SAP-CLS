# P442 Procurement Cycle Time

The registered route is `/proc/cycle-time`, permission `proc.analytics.view`, menu: yes (Procurement), flag `ff.proc.p1510`. Floorplan Report. Source `src/client/modules/proc/CycleTimePage.jsx`.

Roles: Procurement, project managers and directors read the report; BD may not see it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p442-before-1280.png) | [After](p442-after-1280.png) |
| Tablet 768 × 1024 | [Before](p442-before-768.png) | [After](p442-after-768.png) |
| Phone 360 × 740 | [Before](p442-before-360.png) | [After](p442-after-360.png) |

Baseline at `320fb83f` as PROCMGR (synthetic `storesReportsSeed` data: projects Tower X (one site) and Tower Y (nothing bought or stored), cement (bag, reorder level 500) and steel (MT), two vendors (Ambuja and Birla); an approved requisition 20 days back and an emergency one; a direct cement order of ₹4,00,000 approved 10 days back against the requisition (a 10-day cycle) and a comparative-statement order of ₹1,50,000; two approved comparative statements, one not to the lowest bidder; a Tower X site store with bin A-01 and a central warehouse, both approved; cement received 100 at ₹400 and 100 at ₹420 and 50 issued (150 bags, ₹61,500), steel 10 MT at ₹60,000 in the central warehouse (₹6,00,000); 20 bags reserved for WA-17; a count correction of −3 in draft and one of −2 sent). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project and period lost on reload; a stage nobody went through shown as 0 days; tiles of no order shown as 0; the distribution not counted against the orders; an end before the start sent to the server.

## Hooks and services traced

- `GET /proc/analytics/projects`.
- `GET /proc/analytics/cycle-time?projectId=&from=&to=`.

## Changes (no role or business effect)

- Project and period in the address; a period backwards said and not asked for.
- Average, median, longest and orders as tiles in days; “not worked out” when there is no order, not 0.
- A stage nobody went through said as such; the distribution says how many orders it counts.
- Each order with its stage columns, counted; the CSV with its period, “file ready” said.

## Acceptance checks (`e2e/w08-stores-reports.spec.js`, FR-282)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The tiles | PROCMGR | on | 1 order, 10 days average and longest | Pass |
| Stages | PROCMGR | on | A stage nobody went through said, not 0 | Pass |
| The rows | PROCMGR | on | “1 of 1”, the bars count the orders | Pass |
| A period backwards | PROCMGR | on | Said, no request | Pass |
| Restricted role | BD | on | No access, names `proc.analytics.view` | Pass |
| Three sizes | PROCMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): every spend, cycle time, share and exception stays the server's; a report shows one project at a time and nothing of another; nothing is sent twice. India time.

Other checks run for this change:
- gates: `design_literals` (1 colour and 929 lengths, as the baseline), `ui_v3_audit` (it now counts the shared `<Bars>` chart as a chart, so the reports with their parameters stay Report; the generated table also names Chart for the other pages that draw it and moves `/plan/histogram` and `/plant/owning-cost` from Form to Report), `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-reports-checks.test.js` (the report and ledger period, reason, movement, opening lines, reservation, adjustment, bin, store, change and decision): 5 passed; the full unit suite: running when this report was written; see the pull request;
- E2E `w08-stores-reports` (FR-281 to FR-290): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `proc-ana` and `ui-v3`: all passed; `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast) and passing (the unlimited run stops at `/admin/api`, a page this change does not touch); `inv-stock` on desktop and mobile: passed (it now accepts the confirmations asked first, and the keeper's ledger leaves out the rupee columns instead of showing them empty).

Commit: `ae7894f7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P443.
