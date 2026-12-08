# P416 Shortage Heat-map and Long-Lead Items

The registered route is `/proc/mrp-heatmap`, permission `proc.run.view`, menu: yes (Procurement), flag `ff.proc.p1502`. Floorplan Report. Source `src/client/modules/proc/MrpHeatmapPage.jsx`.

Roles: Planners and procurement read the shortage of the latest run of a project; the procurement manager exports it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p416-before-1280.png) | [After](p416-after-1280.png) |
| Tablet 768 × 1024 | [Before](p416-before-768.png) | [After](p416-after-768.png) |
| Phone 360 × 740 | [Before](p416-before-360.png) | [After](p416-after-360.png) |

Baseline at `0ccc17ed` as PROCMGR (synthetic `procPagesSeed` data: project Tower P with two sites, cement and steel with BOQ norms, four vendors (one on hold), an approved requisition of 1,000 bags, an approved request of 40 bags and a draft one, an issued RFQ of 600 bags with one quotation received at ₹380 and a draft at ₹360 for 500, a completed 8-week MRP run, a draft steel parameter set). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the level said by colour alone; no week totals; the project and run not in the address; a failed export swallowed; no row headers.

## Hooks and services traced

- `GET /proc/runs?filter[projectId]`, `GET /proc/runs/:id/heatmap`, `GET /proc/runs/:id/long-lead`.
- `GET /proc/runs/:id/export?kind=HEATMAP|LONG_LEAD&format` (through `procFile`).

## Changes (no role or business effect)

- The project and run in the address; the run named and “Read on … at …”.
- Each cell says its level in words; the item as the row header; a totals row of the net shortage per week.
- Exports with a working label, never twice, and a failure said.

## Acceptance checks (`e2e/w08-proc-pages.spec.js`, FR-256)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The run in India time | PROCMGR | on | The run named, read time shown | Pass |
| Week totals reconcile | PROCMGR | on | Each total equals the server's net sum for that week | Pass |
| No long-lead items | PROCMGR | on | Said in words | Pass |
| Limited connectivity | PROCMGR | on | PDF fails: said; CSV downloads `heatmap.csv` | Pass |
| Restricted role | BD | on | No access, names `proc.run.view` | Pass |
| Three sizes | PROCMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (all through the server's own routes, rules unchanged): the RFQ comparison is the server's landed cost with the lowest marked in words; a partial quantity is allowed on an RFQ line, a fulfilment and a quotation, never more than is left; a duplicate response or a retry is never sent twice (one action at a time, the server's own duplicate rules); only approved, not-on-hold suppliers can be invited; committed value and the PO lifecycle stay the server's; every request, requisition, RFQ and quotation keeps its trace to the receipt and invoice through its document flow. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered to 944), `ui_v3_audit`, `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-proc-pages-checks.test.js` (fulfilment, requisition, consolidation, run, proposal, parameters, RFQ, clarifications, quotation, every key worded in English and Hindi): 10 passed; the full unit suite: running at this commit (no failure in its first 1,060 tests);
- E2E `w08-proc-pages` (FR-251 to FR-260): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `proc-requests`, `proc-mrp`, `proc-rfq`, `proc-cs`, `proc-po` on desktop and mobile, and `w08-site-control` on desktop: all passed;
- visual baselines of the ten routes refreshed (360 px).

Commit: `b8b820ce` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P417.
