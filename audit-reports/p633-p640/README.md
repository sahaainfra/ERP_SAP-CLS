# P633–P640 Billing ledgers and finance masters

Eight routes, one reviewed diff, because the five billing pages share `LedgerPages.jsx`, `mb.css` and the billing export services, and the three finance masters share the new `masterParts.jsx` and `masters.css`. The baseline is `a072c6b4` and the implementation is `d5587ba457950bc63db4ef9d91af33fe98b1e2d2`.

All captures use the synthetic ledger world in `e2e/ctr-fixture.js` (`ledgerWorld`):
- **Client side:** contract `SHA/<tag>` on project A, with retention of ₹50,000 (RA-1) and ₹30,000 (RA-2) less ₹20,000 released (REL-0), so ₹60,000 is held.
- **Subcontract work order WO-1:** retention ₹2,400 and security deposit ₹1,200.
- **Advances and releases:** advance ADV-1 for ₹1,00,000 (approved by PM, COMMGR and CFO), draft advance ADV-2 for ₹40,000, and a draft partial retention release for ₹1,000.

The finance masters use a fresh company with the seeded chart of accounts and cost heads. Feature flags are at their catalogue defaults: `ff.bill.p2207`, `ff.bill.p2208`, `ff.bill.p2209` and `ff.mdm.p0605` are on. The billing overview pages are probed in their classic view (`?view=detail`) behind `ff.ui.p16605`.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/bill/control-tower` | P633 | `bill.control_tower.view` · `ff.bill.p2209` | Overview | QS, COMMGR, PM, CFO, AUD, SE (denied) | Pass |
| `/bill/qs-dashboard` | P634 | `bill.qs_dashboard.view` · `ff.bill.p2208` | Overview (reference QS-C) | QS, COMMGR, PM, DIR, CFO (denied) | Pass |
| `/bill/retention` | P635 | `bill.retention.view` · `ff.bill.p2207` | Overview | QS, PM, CFO, DIR, SE (denied) | Pass |
| `/bill/advances` | P636 | `bill.advance.view` · `ff.bill.p2207` | List report | QS, PM, ACCMGR, DIR, SE (denied) | Pass |
| `/bill/releases` | P637 | `bill.release.view` · `ff.bill.p2207` | List report | QS, PM, CFO, DIR, SE (denied) | Pass |
| `/finance/chart-of-accounts` | P638 | `fin.coa.view` · `ff.mdm.p0605` | Form | ACCMGR, CFO, QS, SE (denied) | Pass |
| `/finance/accounts/account` | P639 | `fin.coa.view` · `ff.mdm.p0605` | Form | ACCMGR, CFO, SE (denied) | Pass |
| `/finance/cost-codes` | P640 | `fin.coa.view` · `ff.mdm.p0605` | Form | ACCMGR, PCMGR, CFO, SE (denied) | Pass |

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-P63x-<route>.png`. The probe results are in `probe-<device>.json`, recorded for each route and role.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 567 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 415 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 323 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

## Defects found at baseline and fixed

**Access.** These changes add no role grants: every control now follows a grant the role already has.
- The control tower showed Export to QS, PM, CFO and AUD, none of whom hold `bill.control_tower.export`. The QS dashboard showed Export to PM and DIR, and retention showed it to DIR.
- The tower's QS dashboard link was shown to CFO and AUD, who cannot open that page.
- New advance and New release were shown to PM, ACCMGR, DIR and CFO. A direct `?new=1` link now shows No permission.
- The server exports for the tower, QS dashboard and retention now keep only projects the user may export, not merely view.

**Exports.**
- Advances and releases had no export on the page. Their server exports stopped at 100 rows, ignored filters and were not behind `ff.bill.p2207`.
- They now go through the shared list exporter: CSV, XLSX and PDF, with view ∩ export scope, every row, search and selection honoured, a UTF-8 BOM, the `x-export-rows` row count and the audit entry.
- The QS dashboard export now includes the whole portfolio, not just the first 100 projects shown on the page.

**State in the address.**
- Tower project; QS dashboard project and drill-down; retention side, project, ledger kind and open ledger; chart-of-accounts tab and filters; account tab; chosen cost head. Reload and Back restore each of them.
- The release link from retention now carries the project, and the release form opens on it.

**Recovery and missing records.**
- A failed tower, dashboard, retention-entries or release-preview read shows an error with Retry.
- `?id=` links to a missing advance, release or account say so instead of leaving a blank page.
- The account page and cost codes offer Reload after a version conflict and keep what was typed.

**Forms.**
- The advance, release, account, chart-of-accounts and cost-code forms check before they send.
- An error summary takes the focus and links to each field. Fields keep their values, and server rule errors (for example, an expense account in an asset group) appear in the same summary.
- Block, delete and dimension rules require a reason. Delete asks first.

**Accessibility and layout.**
- Every link, button, chip and tab on the eight routes is a 44 px target.
- Amounts no longer wrap (₹ on one line, the figure on the next).
- Finance tabs are keyboard tabs (arrow keys, Home and End) with a tab panel.
- Cost heads are named with their code count instead of reading "1 Material 0".
- The QS drill-down panel takes the focus when it opens and returns it to the opener when it closes.
- Wide tables scroll inside a labelled region.

**Shared files.** `mb.css` has two px values (a 2 px stage ring and a 900 px breakpoint) rewritten as equal rem values. They were already over the design-literal baseline before this work and now pass the ratchet. They affect the P613–P625 invoice hub, not these routes. `CvrPages.jsx` is shared with P632; only the control tower part changed.

No figure, KPI definition, unit, as-of date or drill-down target changed.

## Checks run

| Check | Result |
|---|---|
| `node --test --test-concurrency=1 tests/bill-{p633,ledger,p632,cvr,cert,client}.test.js tests/fin.test.js` | 30 pass, 0 fail |
| `e2e/bill-ledger-p633.spec.js` and `e2e/fin-p638.spec.js`, desktop, tablet and phone | 21 pass, 0 fail |
| `e2e/p633-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `bill-cvr` and `bill-cvr-p632` (ctr config); `bill-ledger`, `bill-qsdash`, `fin` (default config, desktop and phone) | 6 pass; 10 pass |
| `npm run build`, `npm run typecheck`, scoped ESLint | Pass |
| `tests/i18n-lint.test.js`, `tests/design-literals.test.js` | 6 pass, 0 fail |
| `npm run erp:route-check`, `npm run erp:openapi` | OK, 5,332 routes, none stale |
| `npm run erp:flag-check` | OK after `--write`; only the flag use counts changed, from the new link gates |

The server test `tests/bill-p633.test.js` covers the following:
- 105 advances and 105 releases, one of them cancelled. Both exports return 104 rows beyond the page, search and selection narrow them to one, and PM gets 403.
- A QS whose export grant is narrowed to project B gets 0 rows, then 1 after an advance moves to B. Turning the flag off makes both export paths return 404.
- The tower, retention and QS dashboard figures and exports, under narrowed export grants, with 110 extra projects so the page shows 100 and the export includes all.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js bill-ledger-p633 fin-p638 --trace off
P633_OUT=audit-reports/p633-p640/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p633-probe --trace off
node --test --test-concurrency=1 tests/bill-p633.test.js tests/bill-ledger.test.js tests/fin.test.js
```

## Open items and next dependency

- **CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts of all eight routes (P633–P640), as shown in [`result/`](result). The QS-C reference named in the P634 brief was not available in the repository; the approval covers the result screenshots.
- **Control tower contract limit.** The tower reads at most 500 contracts before it filters by project, so a company with more contracts could understate the totals. This is not changed here because it changes a KPI definition; it needs a decision from the tower's owner.
- **Ungated tower links.** The tower's leakage and approvals links are not gated by their target pages' grants. They were left for those pages' owners.
- **Next:** integration review with P632, which is the parent of this branch, then P641 onward.

The first tablet probe after the change stalled at the account page because the client was rebuilt while it ran (a design-literal fix in `mb.css`). A rerun on the finished build passed in 1.3 minutes. Desktop and phone were probed on the final client code.
