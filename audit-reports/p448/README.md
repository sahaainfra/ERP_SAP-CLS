# P448 Stock Valuation

The registered route is `/inv/valuation`, permission `inv.stock.values`, menu: yes (Stores), flag `ff.inv.p1601`. Floorplan Report. Source `src/client/modules/inv/StockValuationPage.jsx`.

Roles: Store managers, finance and directors read values; keepers and BD may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p448-before-1280.png) | [After](p448-after-1280.png) |
| Tablet 768 × 1024 | [Before](p448-before-768.png) | [After](p448-after-768.png) |
| Phone 360 × 740 | [Before](p448-before-360.png) | [After](p448-after-360.png) |

Baseline at `320fb83f` as STOREMGR (synthetic `storesReportsSeed` data: projects Tower X (one site) and Tower Y (nothing bought or stored), cement (bag, reorder level 500) and steel (MT), two vendors (Ambuja and Birla); an approved requisition 20 days back and an emergency one; a direct cement order of ₹4,00,000 approved 10 days back against the requisition (a 10-day cycle) and a comparative-statement order of ₹1,50,000; two approved comparative statements, one not to the lowest bidder; a Tower X site store with bin A-01 and a central warehouse, both approved; cement received 100 at ₹400 and 100 at ₹420 and 50 issued (150 bags, ₹61,500), steel 10 MT at ₹60,000 in the central warehouse (₹6,00,000); 20 bags reserved for WA-17; a count correction of −3 in draft and one of −2 sent). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the grouping lost on reload; no “as of” or scope; a zero group drawn; the table foot not added up against the total; the CSV without its total or grouping in the name.

## Hooks and services traced

- `GET /inv/valuation?groupBy=`.

## Changes (no role or business effect)

- Grouping in the address; “Read on … at …” and the scope (stock on hand now, each store’s method, rupees).
- The chart says it shows the biggest groups and draws no zero bar; the foot adds up against the server total, a difference said.
- The CSV names the grouping and the day and carries the total.

## Acceptance checks (`e2e/w08-stores-reports.spec.js`, FR-288)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The total | STOREMGR | on | ₹6,61,500; the rows add up to it | Pass |
| By category | STOREMGR | on | Steel listed, in the address | Pass |
| The CSV | STOREMGR | on | Total 661500 in the file, “file ready” | Pass |
| Restricted role | SK | on | No access, names `inv.stock.values` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): every quantity, balance, rate, value, valuation method, reservation and approval stays the server's; a posted entry is corrected only by a reversing one; nothing is sent twice (one action at a time); a store shows only to those who may see it, and values only with `inv.stock.values`. India time.

Other checks run for this change:
- gates: `design_literals` (1 colour and 929 lengths, as the baseline), `ui_v3_audit` (it now counts the shared `<Bars>` chart as a chart, so the reports with their parameters stay Report; the generated table also names Chart for the other pages that draw it and moves `/plan/histogram` and `/plant/owning-cost` from Form to Report), `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-reports-checks.test.js` (the report and ledger period, reason, movement, opening lines, reservation, adjustment, bin, store, change and decision): 5 passed; the full unit suite: running when this report was written; see the pull request;
- E2E `w08-stores-reports` (FR-281 to FR-290): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `proc-ana` and `ui-v3`: all passed; `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast) and passing (the unlimited run stops at `/admin/api`, a page this change does not touch); `inv-stock` on desktop and mobile: passed (it now accepts the confirmations asked first, and the keeper's ledger leaves out the rupee columns instead of showing them empty).

Commit: `ae7894f7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P449.
