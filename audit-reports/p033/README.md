# P033 Roles directory

The implementation is commit `157cbef6` on `p033/admin-roles`. The brief supplied no pinned SHA. The baseline was GitHub main at `d6ca0d31`. The standalone prompt contract, M-IAM contract, floorplan and execution guide were unavailable, so this checkpoint follows the supplied P033 brief and the repository's list-report patterns.

| Chromium viewport | Baseline | Verified role view |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-desktop.png) | [After](after-desktop.png) |
| Tablet 768 × 1024 | [Before](before-tablet.png) | [After](after-tablet.png) |
| Phone 360 × 740 | [Before](before-mobile.png) | [After](after-mobile.png) and [filter sheet](mobile-sheet.png) |

## Acceptance results

- **Access passed.** ITADM opened `/admin/roles` from the menu with `iam.role.view` and company flag `ff.iam.p0204`. PM received the permission screen. Switching the company flag off produced the feature-disabled screen for ITADM. Both restrictions also hid the menu link.
- **Directory passed.** The baseline contained 44 system roles. The acceptance fixture added 26 matching custom draft roles to one company. A role in another company returned 404. Descending code order matched the server response. The page showed 25 matches on page one and one on page two. Opening page 99 returned to page two.
- **Navigation passed.** ITADM compared two roles selected on different pages. Opening a detail and returning restored the filters, sorting, page, selection and focused role link. Browser Forward and the in-page Back control also passed. The role link met the 44 px minimum and the viewport had no page-level horizontal overflow.
- **Export and recovery passed.** The current-page CSV matched the expected eight columns and quoted field byte for byte. The audit request carried the active filters and one exported row. A simulated 503 hid stale rows, disabled export and displayed the correlation ID. Retry reached the empty state.
- **Role changes passed.** The existing workflow exercised the locked system template, a SYSADM clone, draft permission and field-mask changes, approval before activation, and assignment checks. ITADM retained read and comparison access.
- **Visual approval pending.** The brief records no approved page-and-device reference. The next dependency is review of the three viewport pairs by the module owner.

[Verification results](checks.txt)
