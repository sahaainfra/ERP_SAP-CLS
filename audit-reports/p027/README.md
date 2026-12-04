# P027 Approvals

Route `/admin/approvals`, W02 / M-CORE. Baseline `19f289c4359ed8e320990cbae559533081b96a93`. Implementation `9a5c63e212df9b49a1f9d9d9102fa8b6fc4fc7d7`. The route catalogue classifies this page as a migrated Report. The standalone Prompt Contract, M-CORE document and execution guide were unavailable in the checkout.

| SYSADM viewport | Result | Baseline inbox | Candidate inbox |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | 3 scenarios passed | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet 768 × 1024 | 3 scenarios passed | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone 360 × 740 | 3 scenarios passed | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

## Decision integrity and scope

The baseline substituted “Not approved” for a missing rejection comment and sent whitespace-only comments to the server. The candidate focuses and identifies the required field before sending a decision. A simulated connectivity failure preserves the typed comment and displays the correlation ID. Retrying with the same draft reached the real approval service and produced one rejected step, one audit record containing the reviewer's reason and one outbox event. A separate approval reached APPROVED. Existing version checks, idempotency and server-side decision rules remain in force.

The company inbox requests SUBMITTED records newest first, in pages of 100, and now exposes its server total and page bounds. All 101 synthetic records were reachable. Deciding the only record on page two returned the reviewer to page one with 100 remaining. Dates immediately before and after midnight in India rendered as 31 March at 23:59 and 1 April at 00:00. The route has no user-selectable date range or file export.

With core.requests.view and ff.core.p0106 enabled, SYSADM could review eligible requests. The ITADM maker could read their request, another company's record was excluded, PM was denied, and disabling the company flag hid the menu entry and gated the direct route. The expandable payload detail supported keyboard interaction at each width.

## Verification

Production build, type check, scoped lint, registration of 5,327 routes and 86 service checks passed. All nine focused browser scenarios passed. The About, Architecture, Calculations and route crawl suites passed 51 checks, with one redundant mobile crawl skipped. The crawl covered desktop accessibility and overflow at all three widths.

Visual approval is pending. All three 1280 px themes passed against the stored images. The 360 px and 768 px comparisons exceeded the stored tolerance in all three themes on both the unmodified base and candidate. The six actual image pairs differed by at most 342 pixels between builds. The populated SYSADM screenshots above show the route-specific content for review.
