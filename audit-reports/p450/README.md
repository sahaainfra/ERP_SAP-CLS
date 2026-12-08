# P450 Stock Posting and Opening Stock

The registered route is `/inv/posting`, permission `inv.stock.post`, menu: yes (Stores), flag `ff.inv.p1601`. Floorplan Form. Source `src/client/modules/inv/StockPostingPage.jsx`.

Roles: Store managers and keepers post; BD may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p450-before-1280.png) | [After](p450-after-1280.png) |
| Tablet 768 × 1024 | [Before](p450-before-768.png) | [After](p450-after-768.png) |
| Phone 360 × 740 | [Before](p450-before-360.png) | [After](p450-after-360.png) |

Baseline at `320fb83f` as STOREMGR (synthetic `storesReportsSeed` data: projects Tower X (one site) and Tower Y (nothing bought or stored), cement (bag, reorder level 500) and steel (MT), two vendors (Ambuja and Birla); an approved requisition 20 days back and an emergency one; a direct cement order of ₹4,00,000 approved 10 days back against the requisition (a 10-day cycle) and a comparative-statement order of ₹1,50,000; two approved comparative statements, one not to the lowest bidder; a Tower X site store with bin A-01 and a central warehouse, both approved; cement received 100 at ₹400 and 100 at ₹420 and 50 issued (150 bags, ₹61,500), steel 10 MT at ₹60,000 in the central warehouse (₹6,00,000); 20 bags reserved for WA-17; a count correction of −3 in draft and one of −2 sent). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a movement sent unchecked (a transfer to the same store, a future date, a rate missing for a receipt only refused by the server); the unit not shown with the quantity; posting not asked first though only a reversing entry corrects it; opening lines refused as a whole without naming the line.

## Hooks and services traced

- `GET /inv/stores`, `GET /inv/items`.
- `POST /inv/movements`, `POST /inv/transfers`.
- `POST /inv/opening-stock`.

## Changes (no role or business effect)

- The movement checked before it is sent, each problem in a summary linked to its field; the unit with the quantity and the rate per unit in rupees.
- Posting asked first, naming the movement; what was typed stays when the connection is lost or the server refuses; the balance after it shown.
- Opening lines checked line by line (the first wrong one named), loading asked first with the number of lines.

## Acceptance checks (`e2e/w08-stores-reports.spec.js`, FR-290)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| A movement | STOREMGR | on | Store, item, quantity, rate, date and reason said before sending | Pass |
| Lost connection | STOREMGR | on | Said; the values kept | Pass |
| Posting | STOREMGR | on | Asked first; balance after it 145 | Pass |
| A transfer | STOREMGR | on | No receiving store said | Pass |
| Opening lines | STOREMGR | on | Line 2 named | Pass |
| Restricted role | BD | on | No access, names `inv.stock.post` | Pass |
| Three sizes | STOREMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-INV (all through the server's own routes, rules unchanged): every quantity, balance, rate, value, valuation method, reservation and approval stays the server's; a posted entry is corrected only by a reversing one; nothing is sent twice (one action at a time); a store shows only to those who may see it, and values only with `inv.stock.values`. India time.

Other checks run for this change:
- gates: `design_literals` (1 colour and 929 lengths, as the baseline), `ui_v3_audit` (it now counts the shared `<Bars>` chart as a chart, so the reports with their parameters stay Report; the generated table also names Chart for the other pages that draw it and moves `/plan/histogram` and `/plant/owning-cost` from Form to Report), `i18n_coverage --check`, `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-stores-reports-checks.test.js` (the report and ledger period, reason, movement, opening lines, reservation, adjustment, bin, store, change and decision): 5 passed; the full unit suite: running when this report was written; see the pull request;
- E2E `w08-stores-reports` (FR-281 to FR-290): 10 passed on desktop, skipped on mobile by design (each scenario checks 1280, 768 and 360 itself);
- regressions on desktop: `inv-stock`, `inv-asset`, `inv-count`, `inv-gate`, `inv-grn`, `inv-issue`, `inv-mmd`, `inv-mrc`, `inv-reorder`, `inv-rta`, `inv-transfer`, `proc-ana` and `ui-v3`: all passed; `a0-visual` limited to the ten routes (`VISUAL_ROUTES_FILE`): baselines refreshed (light, dark and high contrast) and passing (the unlimited run stops at `/admin/api`, a page this change does not touch); `inv-stock` on desktop and mobile: passed (it now accepts the confirmations asked first, and the keeper's ledger leaves out the rupee columns instead of showing them empty).

Commit: `ae7894f7` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P451.
