# P018 Integration Log

Implementation `88913cbf` on `p018/integration-log` follows the approved local P017 revision `0b833138`. The brief supplied no pinned SHA. The separate prompt contract, M-CORE contract, floorplan and execution guide were unavailable. The repository UI audit records this page as a List report exception with a dedicated log endpoint. The implementation uses the existing pager, export audit and responsive table conventions.

## Route and workflow

SYSADM and ITADM can read `/admin/integrations/log` through `core.connectors.view` when `ff.core.p0108` is enabled for their company. The Technical Console menu and direct entry were exercised. PM and a company with the flag disabled have no menu entry or report access.

The server filters by search, connector, status, direction and inclusive UTC dates. Timestamps display in IST. The default order is newest first, and the API also supports sorting by duration or status. Filters, order and page are reflected in the URL. Opening a redacted detail adds an entry to browser history. Back restores the list and keyboard focus, and Forward reopens the detail. A direct detail URL can also be closed to its list.

The CSV keeps the established ten-column format and exports only the confirmed current page. The client includes the exact row count and URL filters in the existing export audit. Reading the log performs no connector calls, retries, numbering or financial-year updates. The endpoint supplies a paginated call log and redacted detail. It has no saved-view, bulk action or approval operation.

## Acceptance evidence

- A registered company fixture contained 26 matching calls, calls just outside both UTC day boundaries and a different status. Another company had matching data of its own. The first page matched the live API order. The second page exported one row, including its IST timestamp and quoted error field. The other company's detail returned 404.
- Navigation covered pagination bounds, a stale page number, opening and closing a record, browser Back and Forward, and phone filter-sheet focus. The result region fits the viewport and the detail button meets the 44 px touch target.
- A delayed query disabled export and hid stale rows. A failed read preserved the filter, showed its correlation ID and retried successfully. A genuinely empty company and a filter yielding no results showed distinct messages. Detail recovery retained the filtered page.
- Preliminary checks exposed ambiguous select labels. The controls now have explicit accessible names. The error fixture was corrected to match the API envelope and the phone test now waits for the route to render before opening its filters.

| SYSADM · Chromium viewport | Baseline | Filtered page |
|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/desktop-filtered.png) |
| Tablet 768 × 1024 touch | [Before](screens/before-tablet.png) | [After](screens/tablet-filtered.png) |
| Phone 360 × 740 touch | [Before](screens/before-mobile.png) | [After](screens/mobile-filtered.png) · [Filter sheet](screens/mobile-sheet.png) |

Visual approval is pending. [Verification results](checks.txt)
