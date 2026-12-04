# P044 Organisation

Implementation commit `4f07b11f` covers `/admin/organisation`. The brief supplied no pinned revision, so baseline captures use the connected main commit `ba44de0e`. The standalone prompt contract, M-IAM contract and execution guide were unavailable. The available references were the [organisation discovery note](../../docs/erp/DISCOVERY/02.02.md), [completion record](../../docs/erp/COMPLETION/02.02.md) and [W03 report floorplan](../w03/README.md).

## Report and access

The five tabs show current companies, branches and regions, departments, designations, and locations. The retrieved timestamp identifies when the browser received the result. The API exposes current records without a historical date-range filter. The summary shows the legal-entity scope, active filters and the server's matching-record count. ITADM sees its own company. The company list spans companies for an actor with `org.company.manage`. The other four lists use the actor's company.

ITADM entered from the role-aware menu and by URL with `org.view` and company flag `ff.iam.p0202`. SUPPLIER received the permission screen. Disabling the flag blocked ITADM at the direct route. Both restrictions hid the menu link. HRMGR exercised department and designation changes. SYSADM exercised branch creation. Server checks for version, reason, deactivation blockers and audit events remain in the existing organisation service.

## Results

| ITADM viewport | Original Companies | Updated Companies | Filtered Departments |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-desktop.png) | [After](companies-desktop.png) | [Page two](after-desktop.png) |
| Tablet 768 × 1024 | [Before](before-tablet.png) | [After](companies-tablet.png) | [Page two](after-tablet.png) |
| Phone 360 × 740 | [Before](before-mobile.png) | [After](companies-mobile.png) | [Page two](after-mobile.png) |

- **Reconciliation passed.** Each company fixture contained 26 matching active departments and one division. Another company's matching department stayed outside the result. The report counted 26, showed 25 on the first page and one on the second. A search with zero matches disabled export.
- **CSV passed.** Export from page two produced all 26 matching rows in code order with the six selected columns. The test matched the entire file including its quoted comma, record terminators and header. The audit request carried the row count, status, kind, search and sort. A simulated failed export showed an error and the next attempt succeeded.
- **Read failure and access passed.** A failed filtered read removed the unconfirmed table and disabled export. Retry restored the scoped result. Keyboard arrows moved focus between tabs, export met the 44 px height check, and the page fitted all three widths.
- **Shared code review.** Organisation, Projects & Sites and Cost Centres use OrgList. Its export now fetches through the server's last page, counts records explicitly, prevents repeat clicks and cancels on unmount. The shared CSV helper accepts explicit audit filters. Existing callers can continue using URL filters.
- **Verification.** Production build, typecheck, scoped ESLint and 5,327 route declarations passed. All 79 organisation, access, authorization, identity and user-lifecycle unit/API tests passed, including restricted onboarding, suspension, deactivation, role changes and session expiry. The registry and route checklist passed, including overflow at all three widths and the desktop axe check for serious or critical findings. The six P044 browser tests and all 18 existing Organisation and SoD browser tests passed. An initial test selector matched both a column checkbox and a status filter. The corrected test targets the filter by its combobox role.

## Visual checkpoint

The module owner has no approved page-and-device pair in the brief. The candidate captures below use the repository's SUPADM visual fixture. They are separate from the ITADM acceptance captures above. The percentages are exact changed RGB pixels relative to the tracked image, including dynamic report content. Visual approval is pending module-owner review.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [13.02%](themes/admin-organisation-light-360-desktop-linux.png) | [21.70%](themes/admin-organisation-light-768-desktop-linux.png) | [24.09%](themes/admin-organisation-light-1280-desktop-linux.png) |
| dark | [12.99%](themes/admin-organisation-dark-360-desktop-linux.png) | [24.13%](themes/admin-organisation-dark-768-desktop-linux.png) | [25.27%](themes/admin-organisation-dark-1280-desktop-linux.png) |
| high-contrast | [10.96%](themes/admin-organisation-high-contrast-360-desktop-linux.png) | [8.11%](themes/admin-organisation-high-contrast-768-desktop-linux.png) | [6.94%](themes/admin-organisation-high-contrast-1280-desktop-linux.png) |
