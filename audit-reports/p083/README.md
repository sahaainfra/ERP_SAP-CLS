# P083 · Control Points

An administrator opens CP-ENG-01 in OBSERVE. The form retains the proposed mode and reason when ENFORCE is rejected for insufficient observation. Offline disables Save. The existing service applies eligible changes and sends protected changes for owner and auditor approval. A PM can read the registry and a storekeeper is denied.

`/admin/controls` uses `ff.eng.p0404`. The menu and route require `eng.pcs.view`. Configuration changes require `eng.pcs.manage`.

## Device walkthrough

Baseline `fe0b47c2`. Implementation `1acd0b3b`. The W02 handover, W03 form/list references and Part 04.04 discovery and completion records supplied the context. The standalone prompt contract, M-ENG contract and execution guide were unavailable.

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Original](original/mobile.png) | [Updated](updated/mobile.png) |
| 768 × 1024 | [Original](original/tablet.png) | [Updated](updated/tablet.png) |
| 1280 × 800 | [Original](original/desktop.png) | [Updated](updated/desktop.png) |

## Visual comparisons

The standard SUPADM shell below is compared with its tracked Linux reference. Each value is the percentage of pixels differing under the Playwright comparator. The project tolerance is 1%. The references were adopted on 2026-12-05 under the request to complete pending work. A fresh Chromium run passed all nine comparisons for this route against the adopted references.

| Theme | 360 × 740 | 768 × 1024 | 1280 × 800 |
| --- | --- | --- | --- |
| light | [4.42%](themes/admin-controls-light-360.png) | [3.01%](themes/admin-controls-light-768.png) | [2.42%](themes/admin-controls-light-1280.png) |
| dark | [4.37%](themes/admin-controls-dark-360.png) | [2.96%](themes/admin-controls-dark-768.png) | [2.44%](themes/admin-controls-dark-1280.png) |
| high-contrast | [4.90%](themes/admin-controls-high-contrast-360.png) | [3.95%](themes/admin-controls-high-contrast-768.png) | [2.98%](themes/admin-controls-high-contrast-1280.png) |

The production build, typecheck, changed-file lint, UI page inventory and 17 requested service tests passed. The repository-wide design-literal check reports four pre-existing lengths in ApprovalForms.css and DelegationsPage.css. Neither file changed in this work.

Across the three routes, 21 focused device checks passed, including the corrected control-mode selector. Nine axe scans found zero serious or critical WCAG 2.1 A/AA violations in the main content. Two IAM runs covered password/MFA return to Control Points and authenticated navigation to the two related pages. The controls, documents, engineering and route-crawl suites passed 16 checks with two configured skips. The engineering fixture used the same isolated database as its browser server. GitHub's dependency-review action reported that the repository does not support it.
