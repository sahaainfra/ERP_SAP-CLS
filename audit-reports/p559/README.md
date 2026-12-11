# P559 Observations register

Route `/hse/observations` uses `hse.observation.view` and `ff.hse.p1904`. Baseline `0e350285` and implementation `cac93f21` are on the local development history. Chromium used disposable companies, an HSEE user and two synthetic site observations.

| Device | Baseline | Result |
| --- | --- | --- |
| Desktop 1280 × 800 | [Original](baseline/desktop.png) | [Updated](result/desktop.png) |
| Tablet 768 × 1024 | [Original](baseline/tablet.png) | [Updated](result/tablet.png) |
| Phone 360 × 740 | [Original](baseline/mobile.png) | [Updated](result/mobile.png) |

The original register displayed create and export controls regardless of permission. The CSV endpoint exported the first 100 rows without applying the list query. The register now uses the shared list address and export contracts. HIRA and Observations share the download button and register menu styling.

- The HSEE fixture opens the register and an observation. Search yields zero or one matching row and survives Back. Desktop checks cover saved views, XLSX, PDF and selected CSV. Tablet checks cover an interrupted observation PDF and retry. All three viewports check retrying a filtered CSV, page overflow, and the size of the row selection and create targets. The phone filter sheet restores keyboard focus after Escape.
- CSUP can raise a card and view both records. Export controls are hidden and the export API denies CSUP. GUARD sees the permission state on direct access and has no menu entry. Disabling the company flag removes the HSEE menu entry and shows the disabled state on direct access.
- The API fixture has 105 observations. A severity and search filter matches 104. Sorting by document number puts four on page two at page size 100. Both CSV endpoints return all 104 in order. Selecting one matching and one excluded record exports only the matching one. Tests cover export audits, overdue escalation, corrective action evidence and independent closure, and penalty approval.
- The standalone prompt contract, M-HSE contract and execution guide were unavailable. The supplied brief, W03 list floorplan and part 19.04 records guided the work. On 11 December 2026, the requester approved the P559 desktop, tablet and phone layouts on behalf of the CLS owner.

The production build, TypeScript and scoped ESLint passed. The camp, ESG and safety API suites passed all 17 tests. The combined browser run passed nine tests. Playwright skipped the duplicate tablet case under the mobile project.
