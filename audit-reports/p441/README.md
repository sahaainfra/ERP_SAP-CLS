# P441 Spend Analysis

The registered route is `/proc/spend-analysis`, permission `proc.analytics.view`, menu: yes (Procurement), flag `ff.proc.p1510`. Floorplan Report. Source `src/client/modules/proc/SpendAnalysisPage.jsx`.

Roles: Procurement, project managers and directors read the report; BD may not see it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p441-before-1280.png) | [After](p441-after-1280.png) |
| Tablet 768 × 1024 | [Before](p441-before-768.png) | [After](p441-after-768.png) |
| Phone 360 × 740 | [Before](p441-before-360.png) | [After](p441-after-360.png) |

Baseline at `320fb83f` as PROCMGR (synthetic `storesReportsSeed` data: projects Tower X (one site) and Tower Y (nothing bought or stored), cement (bag, reorder level 500) and steel (MT), two vendors (Ambuja and Birla); an approved requisition 20 days back and an emergency one; a direct cement order of ₹4,00,000 approved 10 days back against the requisition (a 10-day cycle) and a comparative-statement order of ₹1,50,000; two approved comparative statements, one not to the lowest bidder; a Tower X site store with bin A-01 and a central warehouse, both approved; cement received 100 at ₹400 and 100 at ₹420 and 50 issued (150 bags, ₹61,500), steel 10 MT at ₹60,000 in the central warehouse (₹6,00,000); 20 bags reserved for WA-17; a count correction of −3 in draft and one of −2 sent). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the project, period, grouping and drill-down lost on reload and Back; an end before the start sent to the server (a 422); a zero group drawn as a sliver; the table foot not added up against the total; the drill-down not counted; the CSV unnamed by grouping or period.

## Hooks and services traced

- `GET /proc/analytics/projects`.
- `GET /proc/analytics/spend?projectId=&from=&to=&groupBy=`.

## Changes (no role or business effect)

- The project, period, grouping and open group in the address; a period backwards said beside the field and not asked of the server.
- The table names each group by its row header, its foot adds the rows up again against the server total, and a difference is said.
- The open group lists its orders as “n of count”; an empty one is said; a zero bar is not drawn.
- The scope (project and period) named and “Read on … at …”; the CSV names the grouping and period and says when it is ready.

## Acceptance checks (`e2e/w08-stores-reports.spec.js`, FR-281)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The total | PROCMGR | on | ₹5,50,000 over 2 orders; the rows add up to it | Pass |
| A group opened | PROCMGR | on | In the address, “1 of 1”, the order named, kept on reload | Pass |
| Tower Y | PROCMGR | on | Scope named, nothing spent said | Pass |
| A period backwards | PROCMGR | on | “end before start” said, no request | Pass |
| The CSV | PROCMGR | on | Named file, “file ready” said | Pass |
| Restricted role | BD | on | No access, names `proc.analytics.view` | Pass |
| Three sizes | PROCMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): every spend, cycle time, share and exception stays the server's; a report shows one project at a time and nothing of another; nothing is sent twice. India time.

Other checks run for this change:
- gates: `design_literals` (1 colour and 929 lengths, as the baseline), `ui_v3_audit` (it now counts the shared `<Bars>` chart as a chart, so the reports with their parameters stay Report; the generated table also names Chart for the other pages that draw it and moves `/plan/histogram` and `/plant/owning-cost` from Form to Report), `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-reports-checks.test.js` (the report and ledger period, reason, movement, opening lines, reservation, adjustment, bin, store, change and decision): 5 passed; the full unit suite: running when this report was written; see the pull request;
- E2E `w08-stores-reports` (FR-281 to FR-290): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `proc-ana` and `ui-v3`: all passed; `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast) and passing (the unlimited run stops at `/admin/api`, a page this change does not touch); `inv-stock` on desktop and mobile: passed (it now accepts the confirmations asked first, and the keeper's ledger leaves out the rupee columns instead of showing them empty).

Commit: `ae7894f7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P442.
