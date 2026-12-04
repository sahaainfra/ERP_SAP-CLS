# P023 Sample Documents

Route `/admin/sample-documents` uses the M-CORE list report and the company flag `ff.core.p0105`. Baseline commit `f7a053f97dfcddf554d9f2a1bfb42b4af06f1434`. The prompt contract, standalone module contract and execution guide were unavailable in the checkout. The implementation follows the registered route, its service contract, the existing list-location and phone filter controls, and the W03 list floorplan.

## List and record behavior

SYSADM can open the menu entry and direct link with `core.sample.use`. ITADM lacks this permission. Disabling the flag hides the entry and gives SYSADM the feature-disabled state. PM can create documents and manage their attachments under the existing record permissions.

The API lists active documents in the current company and the actor's allowed projects. Status filtering now precedes both the count and the ten-row page query. Sort by ID defaults to newest first. The URL retains the selected record, status, order and page for Back, refresh and sharing within the same access scope. A request past the last page returns the view to the last available page. The phone filter sheet returns focus to its opener. Unnumbered drafts display their title.

The oldest fixture document is submitted and the other eleven are drafts. With the draft filter and oldest-first order, the first page must contain documents 2–11 and the total must be 11. A cancelled filter on this fixture shows the filtered empty state. A list read that repeatedly returns HTTP 503 exposes a correlation ID and retry. A pending submission disables duplicate clicks and can be retried after a failed response.

Creating a document opens it on the newest-first list. Submitting a draft uses its current version and the existing posting and attachment-lock rules. Opening a material request passes the source entity and record ID. File download remains a signed, record-scoped attachment action. The route has no document-list export or saved-view service. The new status and ordering controls are read-only additions. Their acceptance scenario compares the displayed document titles and total to the scoped API and checks pagination, empty results and Back.

## Browser evidence

| Viewport | Baseline | Candidate |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Original](screens/before-desktop.png) | [Candidate](screens/after-desktop.png) |
| Tablet, 768 × 1024 | [Original](screens/before-tablet.png) | [Candidate](screens/after-tablet.png) |
| Phone, 360 × 740 | [Original](screens/before-mobile.png) | [Candidate](screens/after-mobile.png) |

The baseline kept the selection during client-side Back in the tested workflow. Reload then replaced page two's two documents with page one's ten. Each candidate scenario checks the selected document and page after both Back and reload. No approved device and page pair was supplied. The user approved the light, dark and high-contrast phone screenshots on 3 December 2026.

## Visual comparison

The legacy screenshot suite stopped at 360 px in all three themes on both the baseline and the candidate. The table gives differing pixels against the repository snapshots. The suite allows 1%. The separate route scenarios and accessibility crawl exercised all three viewport widths.

| Theme | Baseline | Candidate |
| --- | ---: | ---: |
| Light | 12,744 | 12,993 |
| Dark | 12,676 | 12,919 |
| High contrast | 14,619 | 14,750 |

The candidate includes the new Filters button. Review the attached original and candidate captures before adopting a new reference.

## Verification

Implementation commit `9304a31e3bdf32c9d0d6c835064a34cd4955cde8` on `p023/sample-documents`. Production build, TypeScript, scoped ESLint and the registry check for 5,327 routes passed.

All 79 service tests passed across About, Architecture, events, jobs, numbering and periods. All nine P023 browser scenarios passed. The related About, Architecture, Files and scoped route-crawl run passed 53 checks. Its single scheduled skip is the duplicate mobile crawl because the desktop crawl already runs all three widths. Together these runs cover real document creation, upload and download, version replacement, submission and locking, keyboard focus restoration, 44 px actions, overflow and automated accessibility checks. The three legacy snapshot failures are detailed above. [Test results](checks.txt)

The user approved the integrated 768 px and 1280 px captures in light, dark and high contrast on 4 December 2026. These captures are the tablet and desktop visual references.
