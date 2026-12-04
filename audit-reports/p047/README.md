# P047 Cost & Profit Centres

Implementation commit `57a55622` covers `/admin/cost-centres`. The brief supplied no pinned revision, so the baseline uses the connected main commit `2888b277`. The available references were the [organisation discovery note](../../docs/erp/DISCOVERY/02.02.md), [completion record](../../docs/erp/COMPLETION/02.02.md) and [W03 report floorplan](../w03/README.md). The standalone prompt contract, M-IAM contract and execution guide were unavailable.

## Data and actions

The List view reads the organisation cost-centre endpoint. It shows code, name, kind, parent, mapping and status, with search, filters, sorting, column selection, pagination and CSV export. The report summary identifies the current company, active filters, server count and retrieval time. These are current master records with no date-range parameter or historical reporting period.

The Hierarchy view reads the company organisation tree. Its count includes each parent and descendant once, including inactive centres returned by the service. Its summary identifies the full tree scope and retrieval time. A failed read shows the retry action. List filters and pagination apply only to the list. The arrow, Home and End keys move focus between the tabs.

ITADM holds `org.view` and can inspect both views with company flag `ff.iam.p0202`. ACCMGR holds the additional `org.costcentre.manage` permission. The existing create, edit, deactivate and reactivate actions use the organisation service's validation, version and reason checks. The report uses the existing shared list and CSV helpers. All source changes are confined to the Cost Centres page and its tests.

## Acceptance results

| ITADM viewport | Original list | Filtered list | Company hierarchy |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](before/desktop.png) | [List](list-desktop.png) | [Hierarchy](hierarchy-desktop.png) |
| Tablet 768 × 1024 | [Before](before/tablet.png) | [List](list-tablet.png) | [Hierarchy](hierarchy-tablet.png) |
| Phone 360 × 740 | [Before](before/mobile.png) | [List](list-mobile.png) | [Hierarchy](hierarchy-mobile.png) |

- **Count and scope.** An isolated company held one profit centre and 26 project-mapped cost centres beneath it. Filtering by search, active status, cost kind and project mapping returned 26 rows. Page one held 25 rows and page two held one. The hierarchy held all 27 records and excluded the other company's centre.
- **Export.** From page two, the CSV contained all 26 matching rows. The test compared the whole file, including six headers, mapped project names, the quoted comma and line endings. The audit request carried 26 rows and the applied filter values. A failed export displayed an error and retry produced the expected file. A zero-match search disabled export.
- **Recovery and access.** A failed hierarchy request hid its summary. Retry on an empty company showed zero records. ITADM had menu and direct access and read-only actions. SUPPLIER received the permission screen. Disabling the company flag blocked ITADM at the route. Both restrictions removed the menu link.
- **Layout and keyboard.** The List tab's arrow key moved focus to Hierarchy. The CSV button measured at least 44 px high in each viewport. The route checklist found no horizontal page overflow at any tested width and no serious or critical desktop axe findings.

## Visual checkpoint

The brief records no approved page-and-device reference. Module-owner visual review is pending. Each percentage below is the share of pixels whose RGB values differ from the repository's tracked SUPADM image. The comparison includes dynamic content. Links open the candidate images.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [11.93%](themes/admin-cost-centres-light-360-desktop-linux.png) | [10.96%](themes/admin-cost-centres-light-768-desktop-linux.png) | [11.18%](themes/admin-cost-centres-light-1280-desktop-linux.png) |
| dark | [11.92%](themes/admin-cost-centres-dark-360-desktop-linux.png) | [10.95%](themes/admin-cost-centres-dark-768-desktop-linux.png) | [11.18%](themes/admin-cost-centres-dark-1280-desktop-linux.png) |
| high-contrast | [10.15%](themes/admin-cost-centres-high-contrast-360-desktop-linux.png) | [4.69%](themes/admin-cost-centres-high-contrast-768-desktop-linux.png) | [3.81%](themes/admin-cost-centres-high-contrast-1280-desktop-linux.png) |

## Verification

The production build, TypeScript, scoped ESLint and 5,327 route declarations passed. All 79 organisation, access, authorization, identity and user-lifecycle unit/API tests passed, covering onboarding restrictions, suspension, deactivation, role revocation, session expiry and scope isolation. The nine P047 browser cases passed across all three viewports, including ACCMGR edit, deactivate and reactivate with reasons and corresponding status totals. All 18 Organisation and segregation-of-duties regressions and both route checklist/registry tests passed.
