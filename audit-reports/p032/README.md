# P032 Users

Implementation `62a13f86` on `p032/admin-users` follows the local P031 handover at `940a29d0`. The brief supplied no pinned SHA. The separate prompt contract, M-IAM contract, floorplan and execution guide were unavailable. The repository UI audit classifies this directory as a List report exception. The route uses the Operations filter sheet and URL pagination helpers and retains its directory-specific column picker, saved views, import and lifecycle actions.

## Acceptance

| Scenario at `/admin/users` | Verified result |
|---|---|
| Role and company | ITADM entered from the role-aware menu and by direct URL with `iam.user.view` and `ff.iam.p0203`. PM and a company with the flag off lacked both menu and direct access. When another company had a matching record, its row stayed out of the list and export. |
| Pagination and navigation | A 26-person filtered result showed 25 rows on the first page and one on the second. Opening the last person, using browser Back and Forward, and choosing Back to the list preserved the list address, sort order, page, selection and focused link. An excessive page number returned to the last page. |
| Phone | The filter sheet exposes the status, type, department, project, role, page size and sort controls. Record links have a 44 px touch target. The open column chooser expands in the page, clear of the bottom navigation. |
| Export content | The server granted small exports immediately for an authorized account. The downloaded CSV matched all 26 filtered records in the selected order and column layout, including the record on page two. Directory exports reuse the server’s company scope, masking, formula protection, audit and security log. Existing API callers that omit columns retain the established eight-column export. |
| Export approval | With 1,001 fixture users, ITADM received an approval request. Trying again while pending produced no file. A separate director approved it. The requester downloaded all 1,001 rows and reuse of the approval was refused. Pending requests are reused only for matching reports and filters, including requested columns and sort. |
| Recovery and lifecycle | A failed list read disabled export and removed stale rows. Retry kept the search and showed the empty result. A failed export displayed its correlation ID and succeeded on retry. Neighboring tests covered invitation, saved view, CSV import, bulk invitation, deactivation handover, onboarding, role approval and role restrictions. IAM/API suites cover suspension, inactivity, role removal, session expiry and scoped access. |

## ITADM evidence

| Chromium viewport | Baseline | Updated |
|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [Filtered page](screens/after-desktop.png) |
| Tablet 768 × 1024 | [Before](screens/before-tablet.png) | [Filtered page](screens/after-tablet.png) |
| Phone 360 × 740 | [Before](screens/before-mobile.png) | [Filtered page](screens/after-mobile.png) · [Filter sheet](screens/mobile-sheet.png) |

Visual sign-off is pending. The screenshots are ready for owner review. [Verification results](checks.txt)
