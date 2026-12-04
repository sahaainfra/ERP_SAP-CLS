# P046 Organisation Chart

Implementation commit `60d2e703` covers `/admin/org-chart`. The baseline is P045 commit `9cc4ca0e`. The brief supplied no pinned revision. References were the [organisation discovery note](../../docs/erp/DISCOVERY/02.02.md), [completion record](../../docs/erp/COMPLETION/02.02.md) and [W03 form floorplan](../w03/README.md). The standalone prompt contract, M-IAM contract and execution guide were unavailable.

## Route and form

`/admin/org-chart` uses the company tree returned by `GET /api/v1/iam/org/tree`. ITADM can open the chart from the menu or by direct URL with `org.view` and company flag `ff.iam.p0202`. It can search and print departments, branches and regions, projects and sites, and locations. HRMGR additionally has `org.hr.manage` and can move departments using drag-and-drop or the Move dialog. The mutation sends the department ID, new parent ID and held version. Undo uses the version returned by the successful move. The organisation service checks the hierarchy and writes the audit event.

The Move form now opens on the saved parent. A top-level destination remains available. The unit and its descendants are excluded. Submitting the existing parent shows an inline error and sends zero writes. The action scrolls with the dialog on phones. A transient failure preserves the chosen destination. A version conflict reloads the tree, displays the current parent and requires a new submission. If that reload fails, the dialog offers a retry. A failed Undo can also be retried after a temporary outage.

## Acceptance evidence

| Viewport | ITADM baseline | ITADM updated | HRMGR conflict recovery |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Chart](before/desktop.png) | [Chart](after/desktop.png) | [Move](move/desktop.png) |
| Tablet 768 × 1024 | [Chart](before/tablet.png) | [Chart](after/tablet.png) | [Move](move/tablet.png) |
| Phone 360 × 740 | [Chart](before/mobile.png) | [Chart](after/mobile.png) | [Move](move/mobile.png) |

- **Move and Undo.** The fixture puts Civil and its Laboratory child under Engineering. Another manager edits Civil while the form is open. The selected Finance destination survives the resulting version conflict and a failed refresh. Two immediate submissions produce one successful update using the refreshed version. A failed Undo leaves the retry available. Successful Undo restores Civil under Engineering.
- **Print.** ITADM filters the chart to Finance. The browser test checks that the print button calls the native print entry point, generates a Chromium PDF, reads its text and checks the existing beforeprint audit request. Finance appears in the PDF. Engineering and the other company's unit are absent. The system print dialog was outside automated coverage.
- **Access and recovery.** ITADM sees no Move controls. SUPPLIER receives the permission screen and has no menu link. Disabling the company flag also blocks direct and menu entry. A failed tree request disables print. Retry restores the chart. The shared IAM tests cover onboarding, suspension, deactivation, session expiry, role revocation and project isolation.
- **Accessibility.** The parent selector receives keyboard focus and exposes validation through its label, hint and error. The tabs support arrow keys, Home and End. The Move action met the 44 px height check and the page fitted all three viewport widths.

## Visual checkpoint

The brief records no approved page-and-device reference. The next dependency is module-owner visual review. These SUPADM candidate captures are compared with the repository's tracked visual fixture using exact changed RGB pixels, including dynamic content.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [13.01%](themes/admin-org-chart-light-360-desktop-linux.png) | [2.63%](themes/admin-org-chart-light-768-desktop-linux.png) | [3.18%](themes/admin-org-chart-light-1280-desktop-linux.png) |
| dark | [13.03%](themes/admin-org-chart-dark-360-desktop-linux.png) | [2.63%](themes/admin-org-chart-dark-768-desktop-linux.png) | [3.17%](themes/admin-org-chart-dark-1280-desktop-linux.png) |
| high-contrast | [11.81%](themes/admin-org-chart-high-contrast-360-desktop-linux.png) | [2.62%](themes/admin-org-chart-high-contrast-768-desktop-linux.png) | [3.17%](themes/admin-org-chart-high-contrast-1280-desktop-linux.png) |

## Verification

The production build, TypeScript, scoped ESLint and 5,327 route declarations passed. All 79 unit/API tests for access, authorization, organisation, identity and user lifecycle passed. The six P046 acceptance cases passed on the final build. Three baseline captures and nine light, dark and high-contrast candidate captures are recorded above.

The first regression pass caught changed punctuation in two tab labels. It also recorded HTTP 500 errors on the Cost Centres page during a rebuild. The labels were restored and the 18 Organisation and segregation-of-duties cases passed against an isolated build. A recovery test subsequently caught the parent selector resetting its displayed value after a failed refresh. The final acceptance run verifies that the displayed and submitted parents both remain Finance.

The final combined regression run passed all 18 Organisation and segregation-of-duties scenarios, both registry checks and the route checklist. The checklist covered overflow on phone, tablet and desktop, and serious or critical axe findings on desktop. Playwright skipped the duplicate mobile checklist because the desktop project already sweeps all three widths.
