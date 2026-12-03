# P008 Architecture

Implementation `58086a6c` on `p008/architecture-report` begins at GitHub main commit `fb0a2e4d`. The brief supplied no pinned SHA. The repository UI audit classifies this page as a migrated Report. The separate prompt contract, module contract, floorplan and execution guide were unavailable.

## Route and data

At `/admin/architecture`, SYSADM and ITADM can read the installed guide through `core.arch.view` when the company flag `ff.core.p0101` is enabled. The Technical Console menu and direct entry use the same route. PM is denied. Disabling the flag for a registered fixture company removes the menu entry and blocks the direct route.

The guide reads `GET /api/v1/core/architecture`. The server supplies Markdown, module records and status, the error catalog, pagination conventions and health limits. These describe the current installation. There is no reporting timestamp or date range. The guide documents operational conventions without executing numbering, financial-year, job, outbox or approval operations.

## Verification

| Scenario | Expected and observed |
|---|---|
| Counts and export | One fixture module and three codes appear initially. Searching for HTTP 409 shows two rows in their original order. The downloaded CSV contains exactly those rows, with its original filename, four headers, quoting and CRLF line endings. |
| Empty states | An unmatched search shows 0 of 3, disables export and offers Clear filter. Clearing by keyboard restores the three rows and returns focus to search. An empty source shows 0 of 0, explains the empty catalog and offers no clear action. |
| Recovery and navigation | A delayed read announces loading. A failed read shows its correlation ID. Keyboard retry restores the report and focuses its heading. Section jumps leave the destination visible below the shell header. |
| Access and layout | Menu, direct access, company flag, wide fonts, themes, responsive overflow and touch target checks passed across desktop, tablet and phone. |

The original phone capture showed the shell header covering the error-codes heading. The updated section link leaves room for the header. The original and updated columns show the installed catalog with the same SYSADM identity. The filtered column uses the controlled three-code response.

| Chromium viewport | Original | Updated | Filtered CSV scope |
|---|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) | [Two matches](screens/desktop-filtered.png) |
| Tablet 768 × 1024 touch | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) | [Two matches](screens/tablet-filtered.png) |
| Phone 360 × 740 touch | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) | [Two matches](screens/mobile-filtered.png) |

The requester approved the visual evidence on 2026-12-03. [Check results](checks.txt)
