# P038 — SoD Violations

The P037–P040 integration refreshed this route’s nine [visual references](../../e2e/a0-visual.spec.js-snapshots) for light, dark and high contrast at 360, 768 and 1280 px. The measurements and approval status below describe the original audit. The integration review did not record a separate module-owner sign-off.

Route `/admin/sod/violations` belongs to M-IAM, W02. Baseline `311a68e086f8d285acf5e35e38320a7ec5e805f9`. Implementation `f7177aad1871d1738ea30fda78f1dbc9158201e6`.

ITADM sees the menu entry and can open either report with `iam.sod.view` and `ff.iam.p0205` enabled. PM sees the denied state. Disabling the company flag hides the entry and blocks the direct route. The rule detail link retains its rule ID filter. The violations API supplies company-wide summary counts and separately filters and pages the records. CSV uses the visible page, original column order and escaping, and records the exported row count. The dormant report opens user details through the directory's registered `?user=` address when the reader has user-directory access.

The record dialog offers risk acceptance to resolvers and role removal to authorized administrators for standing assignment conflicts. Other readers can inspect the detail. The original implementation opened the dialog before mounting the selected record and defaulted to risk acceptance. The updated form waits for the detail, checks its current status and requires the server's ten-character reason. The shared FormDialog takes an optional submission permission which defaults to enabled for existing callers.

## Functional verification

| Chromium viewport | ITADM original | Updated result | Capture |
| --- | --- | --- | --- |
| 360 × 740 | [Original](screens/before-mobile.png) | Six scenarios passed | [Updated](screens/after-mobile.png) |
| 768 × 1024 | [Original](screens/before-tablet.png) | Six scenarios passed | [Updated](screens/after-tablet.png) |
| 1280 × 800 | [Original](screens/before-desktop.png) | Six scenarios passed | [Updated](screens/after-desktop.png) |

The route tests use isolated companies. An actual refused self-approval produces a blocked violation for filter, count, pagination and exact CSV checks. Controlled detail responses exercise loading errors, retry, read-only access and the payload for each remedy. The service tests execute the remedies and check business effects. Keyboard checks cover Back, focus restoration, report tabs, the phone filter sheet and the 44 px record action.

The production build, typecheck, scoped lint and registry check for 5,327 routes passed. All 54 service and access checks passed, including onboarding-only access, suspension, deactivation, company scope, project grants, elevation revocation and session expiry. The existing scan and dormant-account flows passed on desktop and phone. The route crawl checked overflow and accessibility at all three sizes in one run. Playwright skipped its redundant mobile project crawl.

## Visual review

Both builds exceeded the existing 1% pixel tolerance for all nine comparisons. The original suite stops a theme after its first failure. We also ran the same screenshot assertions with soft assertions to collect every viewport. The visual suite uses SUPADM. The captures above use ITADM. The numbers below are differing pixel counts against the stored Linux references.

| Theme | Width | Original | Updated |
| --- | ---: | ---: | ---: |
| light | 360 | 14,138 | [14,084](screens/admin-sod-violations-light-360-actual.png) |
| light | 768 | 15,455 | [21,509](screens/admin-sod-violations-light-768-actual.png) |
| light | 1280 | 11,769 | [20,353](screens/admin-sod-violations-light-1280-actual.png) |
| dark | 360 | 14,320 | [14,264](screens/admin-sod-violations-dark-360-actual.png) |
| dark | 768 | 15,193 | [21,195](screens/admin-sod-violations-dark-768-actual.png) |
| dark | 1280 | 11,687 | [20,128](screens/admin-sod-violations-dark-1280-actual.png) |
| high-contrast | 360 | 16,121 | [16,067](screens/admin-sod-violations-high-contrast-360-actual.png) |
| high-contrast | 768 | 21,026 | [27,085](screens/admin-sod-violations-high-contrast-768-actual.png) |
| high-contrast | 1280 | 10,620 | [19,210](screens/admin-sod-violations-high-contrast-1280-actual.png) |

The brief identifies no approved page-and-device reference. Module-owner review of the nine candidate screenshots is the next dependency. The named prompt contract, separate module contract and execution guide were unavailable in the checkout. This run used the [IAM discovery note](../../docs/erp/DISCOVERY/02.05.md), the registered IAM service and the [W03 floorplan references](../w03/README.md).
