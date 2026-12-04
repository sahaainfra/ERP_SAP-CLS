# P040 — Elevation Approvals

The P037–P040 integration refreshed this route’s nine [visual references](../../e2e/a0-visual.spec.js-snapshots) for light, dark and high contrast at 360, 768 and 1280 px. The measurements and approval status below describe the original audit. The integration review did not record a separate module-owner sign-off.

Route `/admin/elevation-approvals` belongs to W02 / M-IAM. The implementation is `aeefdf24346be0a6e8e61deb98d60b857032ed35`. Its baseline is local P039 commit `3dc0d8a5bcda16a764217c1fadf84fc1cf0dc7a3`. Both routes share the elevation filters and detail component. P040 depends on P039 for integration.

## Behavior and access

The route and menu require `iam.elevation.request` and company flag `ff.iam.p0205`. ITADM can open the worklist from the menu or by URL. EMP sees the permission state. Turning off the flag hides the link and blocks direct access. PM can see the queue waiting for their decision. Only holders of `iam.elevation.view` can switch to In force and All. The server supplies the current approval step, requester ownership, status, filtered rows and totals. Decision controls require a pending request assigned to the reviewer and made by a different person. Revocation requires `iam.elevation.revoke` and an active or pending request.

Search, date order, queue, status in All, page and selected elevation are represented in the URL. Opening a record, reloading, and using browser Back restores the filtered queue and focus. The phone filter sheet uses the same controls as the wider layout. Approval keeps the optional comment, rejection requires a comment of at least five characters, and revocation keeps its mandatory reason. Failed decisions retain the draft for retry. The form accepts one write at a time. The detail presents the approval chain, access window, correlated activity and audit entries. The existing route has no export or saved-view action.

## Browser evidence

Each viewport used Chromium, an isolated company for menu checks, and separate signed-in PM requester and ITADM reviewer accounts for the decision flow. The ITADM reviewer completed MFA.

| Viewport | Original | Updated | Filtered queue with a pending request |
| --- | --- | --- | --- |
| 360 × 740 | [Phone](screens/before-mobile.png) | [Phone](screens/after-mobile.png) | [Phone](screens/queue-mobile.png) |
| 768 × 1024 | [Tablet](screens/before-tablet.png) | [Tablet](screens/after-tablet.png) | [Tablet](screens/queue-tablet.png) |
| 1280 × 800 | [Desktop](screens/before-desktop.png) | [Desktop](screens/after-desktop.png) | [Desktop](screens/queue-desktop.png) |

## Verification

The production build, TypeScript, scoped ESLint and the registry check for 5,327 routes passed. All 69 service and access tests passed across `access-client`, `authz-api`, `sod-api`, `iam-api` and `users-api`. Coverage includes onboarding-only access, suspension, deactivation, session expiry, scoped grants, company isolation, audit, revocation and time-limited access.

The named prompt contract, standalone module contract and execution guide were unavailable in this checkout and its attachments. The implementation used the [IAM discovery note](../../docs/erp/DISCOVERY/02.05.md), [IAM completion record](../../docs/erp/COMPLETION/02.05.md), and [W03 list floorplan references](../w03/README.md).

Across the three viewports, 15 P040 functional browser checks passed. They cover reviewer permissions, both entry points, the feature flag, self-decision restrictions, empty queues, page bounds, retry, search, sorting, status filtering, focus, overflow and 44 px row actions. Signed-in scenarios approved a request after a simulated failed write, guarded against duplicate submission, revoked the active grant, and rejected a second request with a reason. Tests checked the final service record. Twelve P039 checks also passed on the shared controls, alongside the existing two SoD browser flows and the three-width accessibility crawl. The crawl skipped its redundant mobile invocation.

## Visual review

The stored Linux screenshots use the SUPADM shell. Both builds were compared at all widths with the repository screenshot settings and soft assertions to record every result. Counts are differing pixels. The tolerance is 1% of the viewport.

| Theme | Width | Original | Updated |
| --- | ---: | ---: | ---: |
| light | 360 | 7,115 | [8,656](screens/admin-elevation-approvals-light-360-actual.png) |
| light | 768 | Pass (≤1%) | [8,079](screens/admin-elevation-approvals-light-768-actual.png) |
| light | 1280 | 10,935 | [12,721](screens/admin-elevation-approvals-light-1280-actual.png) |
| dark | 360 | 7,043 | [8,612](screens/admin-elevation-approvals-dark-360-actual.png) |
| dark | 768 | Pass (≤1%) | [7,911](screens/admin-elevation-approvals-dark-768-actual.png) |
| dark | 1280 | 10,889 | [12,700](screens/admin-elevation-approvals-dark-1280-actual.png) |
| high-contrast | 360 | 10,974 | [11,453](screens/admin-elevation-approvals-high-contrast-360-actual.png) |
| high-contrast | 768 | 10,616 | [12,787](screens/admin-elevation-approvals-high-contrast-768-actual.png) |
| high-contrast | 1280 | 15,366 | [17,335](screens/admin-elevation-approvals-high-contrast-1280-actual.png) |

Seven original comparisons and all nine updated comparisons exceeded tolerance. Light and dark at 768 px newly exceeded the threshold. The brief identifies no approved page-and-device reference. The next dependency is module-owner visual review.
