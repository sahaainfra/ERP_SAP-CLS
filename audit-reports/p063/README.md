# P063 My Drafts

The signed-in user's unfinished forms are available at `/account/drafts` under My Work. The navigation entry uses `self`, and the company flag is `ff.ui.p0302`. The server scopes draft reads and discards to the current user and company. The page lists the form, title, new or existing record, save time and save method. Resume uses the form's registered destination.

Baseline `db40b403`. Implementation commits `35c9f2ed` and `ab95b447`. The W03 List floorplan and the 03.02 discovery and completion records supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable in the workspace.

## Acceptance results

| Scenario | Observed result |
| --- | --- |
| Filter, sort, paginate, resume and return | A project manager filtered 27 drafts to 26 matches. Pages contained 25 and one row. Back from Resume restored the filters, sort and second page. |
| Cancel or confirm discard | Cancel kept the selected draft. Confirm removed it. Discarding the final row on the second page returned the list to the last available page. |
| Export all matches | Exporting from page two produced all 26 rows in title order with the six established CSV columns. The audit entry recorded 26 rows and the active filters and sort. A paged fixture of 5,001 drafts verified that export continues past the former 50-page cutoff. |
| Field access and company isolation | A site engineer saw only their own draft. Switching companies in the same tab reset the search and displayed only their draft in the new company. |
| Failure and retry | A failed read showed a retry action. A failed export displayed an error and could be retried. Both recovered without navigation. |
| Flag disabled | The direct link displayed the disabled-feature state and the menu omitted My Drafts. |

## Browser evidence

| Chromium viewport | Role | Baseline | Updated |
| --- | --- | --- | --- |
| 360 × 740 | Site engineer | [Phone](original/mobile.png) | [Phone](updated/mobile.png) · [Filter sheet](filters-mobile.png) |
| 768 × 1024 | Project manager | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | Project manager | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The final build passed all 12 route scenarios and six screenshot and accessibility runs. The populated list fit each viewport and had no serious or critical WCAG 2.1 A/AA findings. The mobile filter sheet also passed the scan, and Escape returned focus to the Filters button. The production build, typecheck, changed-file ESLint and 16 unit and API checks passed.

The broader accessibility, draft recovery, crawl and PWA checks passed after rerunning the two worker-update checks from the directory serving the build. Their first run modified a separate test copy of the worker. The crawl intentionally skips its duplicate mobile project because one run checks all three widths.

The owner approved the updated phone, tablet and desktop screenshots on 5 December 2026.

The repository visual regression fixture also covers this route in light, dark and high contrast at 360, 768 and 1280 pixels. References above the existing 1% tolerance were refreshed for the approved implementation.
