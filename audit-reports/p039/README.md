# P039 — Request Elevated Access

The P037–P040 integration refreshed this route’s nine [visual references](../../e2e/a0-visual.spec.js-snapshots) for light, dark and high contrast at 360, 768 and 1280 px. The measurements and approval status below describe the original audit. The integration review did not record a separate module-owner sign-off.

The exact route is `/account/elevation`, W02 / M-IAM. The baseline was `311a68e086f8d285acf5e35e38320a7ec5e805f9` and the implementation is `bb6977a661cce29d9918af67cb208e40f2db0161`.

ITADM can open the report from the menu and by URL when the company enables `ff.iam.p0205` and the account holds `iam.elevation.request`. EMP receives the permission state. Switching the flag off hides the entry and blocks the route. The signed-in requester sees their own role, reason, status, remaining time, and approval and audit details. Only a pending request owned by that person offers cancellation.

## Functional results

| Chromium viewport | Original ITADM shell | Updated ITADM shell | Signed-in ITADM request | Outcome |
| --- | --- | --- | --- | --- |
| 360 × 740 | [Original](screens/before-mobile.png) | [Updated](screens/after-mobile.png) | [Detail](screens/detail-mobile.png) | Pass |
| 768 × 1024 | [Original](screens/before-tablet.png) | [Updated](screens/after-tablet.png) | [Detail](screens/detail-tablet.png) | Pass |
| 1280 × 800 | [Original](screens/before-desktop.png) | [Updated](screens/after-desktop.png) | [Detail](screens/detail-desktop.png) | Pass |

The signed-in scenarios use separate synthetic ITADM accounts and MFA. Each submitted an OWN-scoped, four-hour AUD request, compared the filtered display with the live API, inspected its approval detail, reloaded, used Back, and cancelled the request. The server returned one matching row. Checks covered keyboard focus, a 44 px record opener, the phone filter sheet, overflow, and absence of a cancel action on the cancelled record. Errors in the role catalogue and list were retried independently with the form reason preserved. An out-of-range page returned to page one.

The account page uses the existing list and detail APIs and the request and cancel mutations. It always sends the personal-list filter. The approvals page owns decisions and revocations. The signed-in PM-to-AUD regression passed on phone and desktop, including ITADM approval, audit logging, and immediate revocation. The shared detail panel accepts an optional heading-focus setting used by the account page. CSV, print, PDF and saved-view actions were absent from the baseline account report.

Production build, TypeScript, scoped ESLint, and the registry check for 5,327 routes passed. All 69 tests passed across the access client, authorization, SoD, authentication and user lifecycle suites. These include onboarding, suspension and deactivation, project and company scope, role revocation and session expiry. The 17 passing browser checks comprise 12 route scenarios, two signed-in approval flows, two existing development-mode flows, and one accessibility and overflow crawl covering all three sizes. The crawl skips its duplicate mobile project invocation.

## Screenshot comparison

All nine comparisons exceeded the stored 1% tolerance on both builds. The table shows differing pixels against each stored reference. The comparison uses the repository visual suite’s SUPADM shell and soft assertions so every viewport is measured after a failure.

| Theme | Width | Original pixels | Updated pixels |
| --- | ---: | ---: | ---: |
| light | 360 | 11,852 | [11,852](screens/account-elevation-light-360-actual.png) |
| light | 768 | 27,452 | [28,794](screens/account-elevation-light-768-actual.png) |
| light | 1280 | 16,930 | [16,930](screens/account-elevation-light-1280-actual.png) |
| dark | 360 | 11,809 | [11,809](screens/account-elevation-dark-360-actual.png) |
| dark | 768 | 27,168 | [28,548](screens/account-elevation-dark-768-actual.png) |
| dark | 1280 | 16,898 | [16,898](screens/account-elevation-dark-1280-actual.png) |
| high-contrast | 360 | 13,352 | [13,352](screens/account-elevation-high-contrast-360-actual.png) |
| high-contrast | 768 | 31,618 | [32,832](screens/account-elevation-high-contrast-768-actual.png) |
| high-contrast | 1280 | 15,727 | [15,727](screens/account-elevation-high-contrast-1280-actual.png) |

The brief records no approved page-and-device pair. Module-owner visual review is pending. The named prompt contract, standalone module contract and execution guide were unavailable. This run used the [IAM discovery note](../../docs/erp/DISCOVERY/02.05.md), [IAM completion record](../../docs/erp/COMPLETION/02.05.md) and [W03 floorplan references](../w03/README.md).
