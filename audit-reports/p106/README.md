# P106 Document

The document detail route is `/documents/document`. A register link supplies the document ID, and a version link can supply a revision ID. The header identifies the document, revision, status, confidentiality and checkout holder. Actions reflect the server’s permission and lifecycle decisions. Revisions, viewer, approvals, distribution, sharing, related records and history remain on the same route.

Baseline `a7b7a848`. Implementation `0477a78c`. The [module completion record](../../docs/erp/COMPLETION/04.10.md), [W03 form reference](../w03/floorplans/form-SYSADM-mobile.png), registered page, service and validators supplied the contracts available in the checkout. The standalone prompt contract, M-ENG contract and execution guide were unavailable.

## Acceptance

| Scenario | Observed outcome |
| --- | --- |
| Cancel and reopen as DOC | Baseline restored the discarded title on all three devices. The updated form starts from the saved title and focuses it. Save is disabled for unchanged data or a trimmed title under three characters. |
| Failed save and conflict | A simulated outage retained the typed title. Retry saved it. A separate edit advanced the version on the server. Submitting the stale draft reported the conflict and kept the local text. Cancel then displayed the other editor’s saved title. |
| Revision link | A failed version lookup displayed an error and a retry action. Retry opened the requested document. The viewer initially selects the referenced revision when it has a file. |
| Approval and distribution | A site engineer registered a drawing and submitted the attachment. The reviewer and project manager approved it. A document controller retried a failed distribution with the original recipient and saw the resulting recipient row. |
| Menu and access | With company flag `ff.eng.p0410` enabled, AUD saw the menu link and the no-selection message. EMP lacked `doc.document.view`, saw no link, and received the denied state on the direct URL. Disabling the flag hid the AUD link and blocked direct access. |
| Layout and input | The route stayed within the viewport. The edit title received keyboard focus. The Save button measured at least 44 pixels high in both touch projects. |

The production build, type check, scoped lint, 11 service tests and six route-specific browser cases passed. Service coverage includes revision return and resubmit, old-revision download watermarking, document confidentiality, distribution, batch export and import validation.

## Evidence

The editable synthetic drawing is shown under DOC. The baseline and updated captures use the same fixture title, role and viewport.

| Viewport | Original | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Tablet 768 × 1024 | [Before](before/tablet.png) | [After](after/tablet.png) |
| Phone 360 × 740 | [Before](before/mobile.png) | [After](after/mobile.png) |

The stored visual checks use the empty direct route under the super administrator. Five of nine comparisons passed the repository’s 1% threshold. All three themes exceeded it at 360 pixels, as did high contrast at 768 pixels. See the [four difference images](visual-diffs/). No page-and-device visual reference has been approved.

The wider Chromium run passed 12 checks. The page crawl skips its redundant mobile project because its desktop project visits all three widths. One mobile engineering drawing comparison timed out waiting for the second file preview. Both mobile engineering cases passed when rerun in isolation.

## Integration review

The combined P103–P107 build at `bd8e50e9` was compared with fresh captures of the original main commit `a7b7a848` using the same Chromium installation, fixtures, viewports and themes. This route passed all nine comparisons at the repository’s 1% pixel threshold. All 45 comparisons across the five routes passed. The 24 route acceptance checks also passed across desktop, tablet and phone. The earlier results against the stored reference images are recorded above.
