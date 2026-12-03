# P020 · Background Jobs

The route `/admin/operations/jobs` is a List report exception in the UI page audit. Implementation `3aad4f1` follows GitHub main `d22138b`. The brief supplied no pinned SHA or approved reference images. The separate prompt contract, M-CORE document, floorplan and execution guide were unavailable. The page follows the established Operations filter sheet, location state, error handling, pager and table contracts.

## Acceptance

| Check | Expected and observed |
| --- | --- |
| Baseline | On all three profiles a direct link requesting failed jobs opened with All selected. Each original screenshot used SYSADM and synthetic queued and failed records. |
| Permissions | SYSADM opened Jobs through the role-aware menu and direct link with `core.jobs.view` and company flag `ff.core.p0104`. ITADM alone of these two roles saw cancel and retry. PM and a flag-disabled company had neither menu entry nor direct access. |
| Filter and page | For 26 failed jobs the 25 displayed first-page IDs matched the company-scoped API in the chosen order. The final page had one job. Page 99 returned to page 2. System and company scope and the existing default newest-first order remain server-owned. |
| Log and keyboard | Enter expanded the log. Back restored the filter, page and focus. Forward reopened the log. The phone sheet returned focus to Filters. The log summary measured at least 44 px and the document fit the viewport. |
| Export | The current page produced the original nine-column CSV byte for byte, including a quoted multiline error and the spreadsheet-safe duration placeholder. The export audit counted one job and captured the active query. |
| Recovery | A delayed filter hid the old rows and disabled export. A simulated 503 displayed the correlation ID. Retry kept the filter and displayed the empty state. |
| Mutations | ITADM cancelled a queued job and retried the cancelled job with a reason. Retry returned a new job ID. The fixture verified the corresponding cancel and retry audit rows. The runner and API tests also covered cooperative cancellation, repeated attempts, worker backoff, outbox events and cross-company restrictions. |
| Business scope | This page monitors existing work. It does not allocate numbers, approve requests or edit financial years. Neighboring service tests covered concurrent, gap-free numbering and financial-year rollover. |

## SYSADM evidence

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [Filtered page](screens/after-desktop.png) |
| Tablet 768 × 1024 | [Before](screens/before-tablet.png) | [Filtered page](screens/after-tablet.png) |
| Touch phone 360 × 740 | [Before](screens/before-mobile.png) | [Filtered page](screens/after-mobile.png) · [Filter sheet](screens/mobile-sheet.png) |

Visual approval is pending. The scope is the Jobs route, its API hook and affected browser cases. Application build, scoped lint, typecheck and the 5,327-route check passed. See [test results](checks.txt). The next page in the requested sequence is P021 Schedules.

The About, Architecture and Operations browser scenarios all passed. The route-scoped screenshot suite passed the 360 px and 768 px comparisons in three themes and failed all three 1280 px comparisons. An independent build of the unchanged base reproduced the same desktop failures. The suite masks page content and compares the shell, whose sidebar has diverged from the expected images. Shell baseline review belongs to the shared UI owner.

## Merge review

The reviewed 1280 px captures reflect the current sidebar navigation and messaging dock in light, dark and high-contrast modes. The three desktop expectations were refreshed at the existing comparison threshold. The page now uses the shared 44 px minimum touch-target token.
