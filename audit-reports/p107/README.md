# P107 Upload / New Revision

The route `/documents/new` registers a controlled document and opens its draft revision. The deep link `?document=<id>` opens an existing revision. The menu and direct route require `doc.document.create` and company flag `ff.eng.p0410`. File operations use the draft version ID. Submission follows the reviewer and approver configured for the document type.

Baseline `a7b7a848`. Implementation `f824f0b2`. The [document management record](../../docs/erp/COMPLETION/04.10.md), [form reference](../w03/floorplans/form-SYSADM-mobile.png), service validators and route registration supplied the available contracts. The standalone prompt contract, M-ENG contract and execution guide were unavailable.

## Acceptance

| Check | Outcome |
| --- | --- |
| Type lookup and attachment lookup | A simulated service outage displayed a retry. Retrying the type lookup kept the entered title. Retrying the revision lookup reopened the attachment step. Baseline omitted the type error and the revision retry action. |
| Registration and dependent fields | The site engineer could not submit an untouched form or a two-character title. A dated type required its validity date. Switching to Drawing allowed registration without sending the hidden date. Keyboard Tab moved from Title to Document type. |
| Duplicate registration | The test allowed the server to register the drawing, then dropped the success response. The form retained its values. Retrying returned the original document ID. |
| Checkout, roles and flag | A second document controller could open the checked-out revision with read-only attachments. The baseline displayed an uploader. EMP received the denied state and had no menu entry. DOC had the menu entry until the company flag was disabled, which also blocked direct access. |
| File and approval | SE uploaded a synthetic PDF, selected Replace, uploaded the replacement and waited for a clean scan. The reviewer and PM approved the submitted revision and the issued drawing opened in the viewer. |
| Service regression | All 11 document and engineering service tests passed, including return and resubmission, superseded revisions, confidentiality, distribution, import validation and export. |
| Responsive layout | The registration form fit each viewport. The primary action measured at least 44 pixels high in both touch projects. |

## Browser evidence

The screenshots show the SE registering a synthetic drawing before attachment.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Tablet 768 × 1024 | [Before](before/tablet.png) | [After](after/tablet.png) |
| Phone 360 × 740 | [Before](before/mobile.png) | [After](after/mobile.png) |

Three of nine stored screenshot comparisons passed. In light, dark and high-contrast themes the 1280-pixel viewport passed, while the 360- and 768-pixel views exceeded the 1% threshold. [Visual differences](visual-diffs/). The brief identifies no approved page-and-device reference.

The production build, type check and scoped lint passed. Playwright passed 17 desktop and phone checks plus both tablet checks. The crawl skips its duplicate mobile project because the desktop project already checks all three widths.

## Integration review

The combined P103–P107 build at `bd8e50e9` was compared with fresh captures of the original main commit `a7b7a848` using the same Chromium installation, fixtures, viewports and themes. This route passed all nine comparisons at the repository’s 1% pixel threshold. All 45 comparisons across the five routes passed. The 24 route acceptance checks also passed across desktop, tablet and phone. The earlier results against the stored reference images are recorded above.
