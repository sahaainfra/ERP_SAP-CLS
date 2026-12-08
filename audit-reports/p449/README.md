# P449 Stock Adjustments

The registered route is `/inv/adjustments`, permission `inv.adjustment.view`, menu: yes (Stores), flag `ff.inv.p1601`. Floorplan List report. Source `src/client/modules/inv/StockAdjustmentsPage.jsx`.

Roles: Keepers and store managers raise adjustments; a second store manager approves; BD may not see them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p449-before-1280.png) | [After](p449-after-1280.png) |
| Tablet 768 × 1024 | [Before](p449-before-768.png) | [After](p449-after-768.png) |
| Phone 360 × 740 | [Before](p449-before-360.png) | [After](p449-after-360.png) |

Baseline at `320fb83f` as STOREMGR (synthetic `storesReportsSeed` data: projects Tower X (one site) and Tower Y (nothing bought or stored), cement (bag, reorder level 500) and steel (MT), two vendors (Ambuja and Birla); an approved requisition 20 days back and an emergency one; a direct cement order of ₹4,00,000 approved 10 days back against the requisition (a 10-day cycle) and a comparative-statement order of ₹1,50,000; two approved comparative statements, one not to the lowest bidder; a Tower X site store with bin A-01 and a central warehouse, both approved; cement received 100 at ₹400 and 100 at ₹420 and 50 issued (150 bags, ₹61,500), steel 10 MT at ₹60,000 in the central warehouse (₹6,00,000); 20 bags reserved for WA-17; a count correction of −3 in draft and one of −2 sent). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the search lost on Back; sending not asked first; withdraw and cancel asked their reason in a prompt; a return accepted without a reason; the form checked only by the server; the lines without a total.

## Hooks and services traced

- `GET /inv/adjustments` (list).
- `GET /inv/adjustments/:id`, `POST /inv/adjustments`, `PATCH /inv/adjustments/:id`, `POST /inv/adjustments/:id/:action` (submit, withdraw, cancel), `GET /inv/adjustments/:id/history`.
- `POST /workflow/tasks/:id/act`.

## Changes (no role or business effect)

- The list search in the address (kept on Back); “Read on … at …”.
- The lines with a total in the foot; sending asked first; withdraw and cancel ask their reason on the page.
- The approver’s return and rejection need a reason; the form checked before sending, each problem linked to its field.

## Acceptance checks (`e2e/w08-stores-reports.spec.js`, FR-289)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Search kept | STOREMGR | on | Adjustment found, opened, Back shows the search | Pass |
| The record | STOREMGR | on | Cement −3, sending asked first | Pass |
| Cancelling | STOREMGR | on | A short reason refused on the page | Pass |
| Returning | STOREMGR (approver) | on | No reason refused | Pass |
| The form | STOREMGR | on | Store, item, change and reason said | Pass |
| Restricted role | BD | on | No access, names `inv.adjustment.view` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): every quantity, balance, rate, value, valuation method, reservation and approval stays the server's; a posted entry is corrected only by a reversing one; nothing is sent twice (one action at a time); a store shows only to those who may see it, and values only with `inv.stock.values`. India time.

Other checks run for this change:
- gates: `design_literals` (1 colour and 929 lengths, as the baseline), `ui_v3_audit` (it now counts the shared `<Bars>` chart as a chart, so the reports with their parameters stay Report; the generated table also names Chart for the other pages that draw it and moves `/plan/histogram` and `/plant/owning-cost` from Form to Report), `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-reports-checks.test.js` (the report and ledger period, reason, movement, opening lines, reservation, adjustment, bin, store, change and decision): 5 passed; the full unit suite: running when this report was written; see the pull request;
- E2E `w08-stores-reports` (FR-281 to FR-290): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `proc-ana` and `ui-v3`: all passed; `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast) and passing (the unlimited run stops at `/admin/api`, a page this change does not touch); `inv-stock` on desktop and mobile: passed (it now accepts the confirmations asked first, and the keeper's ledger leaves out the rupee columns instead of showing them empty).

Commit: `ae7894f7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P450.
