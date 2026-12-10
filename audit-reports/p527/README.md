# P527 NCR Register acceptance

Route `/qa/ncrs` uses the List report floorplan, permission `qa.ncr.view`, and company flag `ff.qa.p1804`. The baseline is `bce724e5f3423c55980e7af9f6a1db4fcda3456d`. The implementation is `39b2700dd1adc9e62ae4e46eb82b9e97bf1cdc11`.

| Check | Expected outcome |
| --- | --- |
| Register and navigation | QCE can open the register from the role menu or by URL. Search narrows two NCRs to one or zero. The record link works from the keyboard and Back restores the search. |
| Scope and exports | A filtered CSV includes the matching NCR and excludes the other NCR. A service fixture with 103 matching records gives five pages of 25 or fewer, with the same final three records in sorted list and export order. Selected IDs intersect with the active filter. |
| Recovery | After a simulated disconnection, the register loads on Retry and the CSV downloads on a second attempt. The closed NCR prints as a PDF. |
| Permission and rollout | SE can view and rectify. Create and export controls follow their permissions. A store manager can read a corrective action. Its completion controls require authorization. CFO sees the permission state on direct access. Disabling the company flag hides the menu entry and blocks direct access. |
| NCR lifecycle | QCE records a major defect and corrective action. SE reports rectification and completes the action. A signed, approved re-inspection supports closure. A second QCE and QCMGR approve. Service tests also exercise failed inspection origins, concession review and rejection, open-action closure blocks, back-charges and company isolation. |

## Register captures

The browser used the development role shell, a synthetic project and one closed major NCR for the screenshots. Each full-page image was captured with the viewport shown below.

| Browser viewport | Baseline | Implementation |
| --- | --- | --- |
| Chromium desktop, 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Chromium tablet, 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Chromium phone, 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Visual approval is pending with the QA module owner. The brief names no approved page-and-device reference. The named prompt contract, M-QA contract and written floorplan were unavailable in the checkout. The register uses the existing ListReport, saved-view and responsive card components. Sample and calibration records belong to the QA test workflow. The related service suite was included in regression testing.

All three viewport checks passed for the exact route. The baseline passed three browser runs. The implementation passed 12 QA browser regression cases and 18 service tests. The final NCR-specific runs passed all three browser cases and all four service tests. Production build, typecheck and changed-file lint passed.
