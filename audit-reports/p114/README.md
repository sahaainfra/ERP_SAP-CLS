# P114 Import Job

The report at `/import/job?id=<id>` covers one company's upload. Its heading identifies the import type and filename. The report includes the starter, start time, template version, status, source-row totals, validation issues and commit outcome. Dates use the application's IST display preference. The route requires `xl.import.use` and company flag `ff.eng.p0413`.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `a811efc118f0ec9f59bcbd0e9b9a5aaf3b11f68f`. Implementation commit `d799898aeff4d417a8ab9f1d9f27e99399a22447`.

## Acceptance checks

- **Maker.** HRMGR opened the report by job ID. A two-row Designations workbook yielded one correct row to create and one invalid row. The Errors tab and downloaded XLSX identified the same source row, code and missing name. Retrying a failed download succeeded. Committing the valid row produced one creation. The lost-response fixture verified recovery from the server's recorded outcome.
- **Access.** AUD could read this company's job and had no Commit control. A different HRMGR received a missing-job response and HTTP 404 for the error workbook. DIR lacked the route permission. The HRMGR menu entry without a job ID opened the job chooser. Switching off the company flag gated the deep link and removed the menu entry.
- **States and navigation.** A 51-row workbook produced one row on preview page two and an empty Errors tab. A simulated partially saved job disclosed the saved row before cancellation. Dismissing that dialog preserved the partial state. Accepting cancellation on a real preview job produced the cancelled status and timestamp. A synthetic time pair straddling midnight IST displayed the two calendar years.
- **Accessibility.** All three maker viewports were checked for horizontal overflow, 44 × 44 CSS pixel action targets and WCAG 2/2.1 A and AA axe violations in the report. Arrow-key navigation moves focus and selects the associated tab panel.

The baseline displayed loose counters, offered Commit without the import-type right and described cancellation as saving nothing even for partially saved jobs. The updated report uses the CLS KPI tiles, checks the template permission, shows progress and refreshes the authoritative state after an interrupted action. Preview and Errors use the current job version and page. The existing server governs writes, exports, company scope and audit.

The repository's part 04.13 discovery and completion records and the existing Report floorplan informed implementation. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual approval is pending a page-owner review against an approved device reference.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. All 21 selected unit and API tests passed. Chromium passed 18 browser cases and skipped two mobile-project repeats of scenarios that already cover all three viewports. Each viewport passed the touch-target, overflow and scoped axe checks.
