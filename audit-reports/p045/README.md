# P045 Projects & Sites

Implementation `bab74172` covers `/admin/projects`. The brief supplied no pinned SHA. The baseline was local P044 commit `6ed57c08`, which contains the shared organisation report and CSV implementation this page uses. The standalone prompt contract, M-IAM contract and execution guide were unavailable. Sources included the [organisation module discovery](../../docs/erp/DISCOVERY/02.02.md), [completion record](../../docs/erp/COMPLETION/02.02.md) and [W03 report floorplan](../w03/README.md).

## Scope and records

With `org.view` and company flag `ff.iam.p0202`, ITADM can open Projects & Sites from the menu or direct URL. Projects and Sites have independent searches, filters, columns, sorting, pagination and CSV exports. Selecting a project opens its details, sites, approvals and timeline. Selecting a site opens its details, geofence, approvals and timeline. Opening records uses the existing in-page navigation.

The main lists report matching records in the actor's company and access scope. Within a project, the Sites report displays the parent project code and sends its ID as a fixed filter. All three show the time data was retrieved. Project start and end are business dates. The API offers a current snapshot without a reporting-period selector.

## Acceptance

| ITADM viewport | Original report | Updated report | Sites within a project |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-desktop.png) | [After](after-desktop.png) | [Sites](project-sites-desktop.png) |
| Tablet 768 × 1024 | [Before](before-tablet.png) | [After](after-tablet.png) | [Sites](project-sites-tablet.png) |
| Phone 360 × 740 | [Before](before-mobile.png) | [After](after-mobile.png) | [Sites](project-sites-mobile.png) |

- **Totals and date boundaries.** The acceptance company contained two draft projects and two camps. Filtering by draft bridge returned one project and left the company Sites total at two. Another company's identically coded bridge was excluded. The bridge detail displayed 29 February and 1 March 2028. The project export retained the ISO start date.
- **CSV and audit.** The tests matched every byte of the filtered project export, the company site export, and the bridge-only site export. The latter contained one camp with a comma in its name and omitted the road camp. Audit requests carried the corresponding filters, row counts and the project ID for the nested export. An empty search disabled export. A simulated failed export offered a retry that produced the expected file.
- **Recovery and access.** A simulated failed project read hid the table and disabled export. Retry restored it. ITADM could inspect the draft without creating or activating it. SUPPLIER lacked menu and direct access. Switching the flag off also removed the menu link and blocked direct access for ITADM.
- **Shared components.** The report reuses P044's confirmed rows, retrieval time, filtered exports and audit handling. OrgList now omits the empty Actions column when a controlled record opens through its link. The project and site object tabs support arrow keys, Home and End. Project links met the 44 px height check on all three viewports.
- **Workflow coverage.** The organisation regression exercises project and site creation, activation through the project director and project control, direct draft geofence editing, a governed change on an active site, and deactivation blockers. The IAM suites exercise onboarding restrictions, role revocation, suspended and inactive users, project isolation and session expiry.

## Visual checkpoint

The brief records no approved page-and-device reference. The module owner's visual review is pending. The percentages below are exact changed RGB pixels against each tracked SUPADM image, including dynamic content and fixture differences. The links open the candidate images.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [20.28%](themes/admin-projects-light-360-desktop-linux.png) | [41.32%](themes/admin-projects-light-768-desktop-linux.png) | [34.84%](themes/admin-projects-light-1280-desktop-linux.png) |
| dark | [20.26%](themes/admin-projects-dark-360-desktop-linux.png) | [41.31%](themes/admin-projects-dark-768-desktop-linux.png) | [34.83%](themes/admin-projects-dark-1280-desktop-linux.png) |
| high-contrast | [10.68%](themes/admin-projects-high-contrast-360-desktop-linux.png) | [7.54%](themes/admin-projects-high-contrast-768-desktop-linux.png) | [6.76%](themes/admin-projects-high-contrast-1280-desktop-linux.png) |

## Verification

Production build, TypeScript, scoped ESLint and 5,327 route declarations passed. All 79 access, authorization, organisation, identity and user-lifecycle unit/API tests passed. All six P045 browser tests and all 18 Organisation and segregation-of-duties regression tests passed. The route checklist and registry checks passed, including all three widths and the desktop axe scan for serious or critical findings.
