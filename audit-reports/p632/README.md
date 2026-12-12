# P632 CVR Workbench

The QS and project manager open `/bill/cvr` under Contracts & Billing. The route requires `bill.report.view` and `ff.bill.p2209`. The baseline is `54617512` and the implementation is `aa0dfb67abfefbc6f4c1615ea21e7c7e9ea69eda`. Both captures use three synthetic draft reports for September through November 2025 with cumulative costs of ₹12,500, ₹25,000 and ₹37,500.

| Chromium viewport | Baseline | Result | QS and PM checks |
|---|---|---|---|
| Desktop 1280 × 800 | [Before](baseline/desktop.png) | [After](result/desktop.png) | Pass |
| Tablet 768 × 1024 | [Before](baseline/tablet.png) | [After](result/tablet.png) | Pass |
| Phone 360 × 740 | [Before](baseline/mobile.png) | [After](result/mobile.png) | Pass |

## Expected and verified register behavior

- The QS opens the menu entry or direct link and sees three reports with month, approval status, value, cost and margin. Month sort reverses the order. Page 99 returns to the only available page. The October draft search gives one row, an unmatched search gives zero, and applying the saved view restores October. Back from `?id=` restores the filtered address and search.
- The PM sees the register without preparation or export controls. A direct `?new=1` request is denied. GUARD has no menu entry or direct access. Disabling the flag hides the QS entry and blocks the route and both export endpoints.
- The shared list provides labeled phone cards, focus restoration after closing the filter sheet, and export progress. Check page overflow, visible 44 px controls and scoped axe violations. Interrupted register and preview requests must recover on retry. Saving stays disabled until a successful preview for the selected project and month.
- The QS prints a record PDF and downloads filtered CSV, XLSX and PDF files. Selecting October excludes November. The direct CSV keeps the UTF-8 BOM, 11 columns, filename pattern and row-count audit. The shared exporter serves workbook and list PDF requests. The original implementation capped both paths at 100 rows and ignored CSV filters. The regression covers 104 eligible rows, one cancelled report, narrowing by search and selection, and a PM with QS export access restricted to one project.

## Billing checks

The register reads `/bill/reports`. The draft form loads options and previews owner data before saving. Submission rebuilds the figures. The workflow fixture uses ₹90,000 certified, ₹2,00,000 actual cost, a ₹10,000 assessed claim and a ₹10,000 accrual. PM, COMMGR and PD approve the loss in order and the report locks. The control tower owns its own options and reports.

All 28 server tests passed across CVR, P632, certification, measurement, client billing and subcontract billing. These cover approved BOQ and location references, quantity and deductions, previous and cumulative work, certification through the period end, tax, retention and approval controls. No calculation or workflow rules changed.

## Reproduction and review

Run `npm run build`, then `PW_EXE=/usr/bin/chromium npx playwright test -c playwright.ctr.config.js bill-cvr bill-cert.spec`. Run the server checks with `node --test --test-concurrency=1 tests/bill-{cvr,p632,cert,mb,client,sub}.test.js` in Bash.

The first combined browser run hit a trace stream error and a server error on tablet reload during a concurrent rebuild. On the completed build, all three P632 register tests and all three certification tests passed. The tablet and phone approval workflows passed. Desktop exceeded the five-second reload assertion, although the captured heading showed Certified and Locked. The unchanged desktop workflow passed on its isolated rerun, including both control tower role checks. The build, type check, scoped ESLint and route check passed. The route check covered 5,332 declarations.

The shared prompt contract, separate M-BILL contract, execution guide and approved device reference were unavailable. The P632 brief, UI V3 list floorplan, discovery 22.09 and existing billing register patterns guided the work.

**CLS visual approval recorded on 12 December 2026.** The requester approved the desktop, tablet and phone layouts. The next step is integration review with P631, which is the parent of this branch.
