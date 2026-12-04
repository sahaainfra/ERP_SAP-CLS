# P041 Access Reviews

The W02 / M-IAM list report at `/admin/access-reviews` was tested on baseline `c5d7f254558210006a47b2302af35d0e21c0e539` and implementation `ed7033561ea95a4b63c55991b111f8763c3c911f`. The route registry requires `iam.review.view` and company flag `ff.iam.p0205`. AUD has the view and management permissions. ITADM lacks the view permission in the seeded template. The checkout provided [IAM discovery](../../docs/erp/DISCOVERY/02.05.md), the [completion record](../../docs/erp/COMPLETION/02.05.md) and the [W03 list floorplan](../w03/README.md). The standalone prompt contract, module contract and execution guide were unavailable.

## Campaign workflow

The scoped campaign list requests 25 rows per page, sorted by descending code, with an optional status filter. A campaign shows scope, due date, status and decision progress. Opening it now adds its ID to the URL and focuses its heading. Browser Back restores the filtered list and the open button's keyboard focus. Narrow screens use the shared filter sheet and labeled campaign cards.

Management actions start, reassign, cancel or close a campaign. Closure applies revocations after all lines have decisions. The reviewer worklist is a separate route. The detail export writes the current server page of up to 50 lines, in its original column order. Multiline comments count as one row in the export audit. Pending or failed line queries disable export.

## Acceptance results

| Viewport | Populated AUD shell | Route, permission and flag checks |
| --- | --- | --- |
| 360 × 740 | [Original](original/mobile.png) · [Updated](updated/mobile.png) | Passed |
| 768 × 1024 | [Original](original/tablet.png) · [Updated](updated/tablet.png) | Passed |
| 1280 × 800 | [Original](original/desktop.png) · [Updated](updated/desktop.png) | Passed |

All nine P041 browser tests passed. They use deterministic campaign and line responses for the populated view, page correction, CSV bytes, export audit, empty decision filter, focus, reload and Back. They use an isolated live company for the empty list, network retry, AUD menu visibility, ITADM denial and company flag checks. Each viewport passed the overflow and 44 px campaign-button assertions. All nine related SoD browser scenarios passed. The original combined run reused mobile company codes for tablet and returned three HTTP 409 responses. Running the tablet project with its own test database resolved the fixture collisions.

The production build, TypeScript and scoped ESLint checks passed. All 61 access, authorization, identity and SoD tests passed. These cover campaign creation, reassignment, cancellation, close-time revocation, scope isolation, onboarding restrictions, suspension, session expiry and role revocation. The browser fixtures exercise presentation and export. The signed-in service tests exercise the campaign mutations.

## Integration update

The request to complete and merge P041–P043 authorized integration. The nine linked theme and viewport captures are now the stored regression references. The table below records the comparison against the earlier references. Independent module-owner sign-off was not recorded.

## Original visual checkpoint

The repository visual runner uses SUPADM and an empty synthetic company. Each candidate was compared to its stored reference with the existing 1% Playwright pixel tolerance. The phone layout now uses the filter sheet and larger touch controls. The next dependency is module-owner review of the three phone references.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| Light | [10,745 differing pixels, 4.03%](themes/admin-access-reviews-light-360.png) | [Passed](themes/admin-access-reviews-light-768.png) | [Passed](themes/admin-access-reviews-light-1280.png) |
| Dark | [10,618 differing pixels, 3.99%](themes/admin-access-reviews-dark-360.png) | [Passed](themes/admin-access-reviews-dark-768.png) | [Passed](themes/admin-access-reviews-dark-1280.png) |
| High contrast | [11,904 differing pixels, 4.47%](themes/admin-access-reviews-high-contrast-360.png) | [Passed](themes/admin-access-reviews-high-contrast-768.png) | [Passed](themes/admin-access-reviews-high-contrast-1280.png) |
