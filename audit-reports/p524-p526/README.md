# P524–P526 QA acceptance

Baseline `31606ec4a2323e80ef0fdbd93b622bce6aac398f`. Implementation `51b77a060004c808520a67f73fb5976028cbe3a5`. The three routes use the company flag `ff.qa.p1803`.

| Route | Role | Expected result |
| --- | --- | --- |
| P524 · `/qa/test-compliance` | QCE | For 100 bags at one test per 50 bags, the scoped report and CSV agree on two required, two requested and zero shortfall. A second project without receipts has no rows. An interrupted report request retains the project selection for retry. |
| P525 · `/qa/lab-equipment` | QCE | Searching for the compression machine excludes the sieve from both the register and the CSV. Back restores the search after viewing calibration. A service fixture checks 101 matching rows and a single selected ID. |
| P526 · `/qa/test-catalogue` | QCE and QCMGR | The inspector can open the standard and its limits with the keyboard. The fields are disabled and Save is hidden. Back restores the search. The manager can open the new-test form. |

The service suites exercise failed and passed samples, approval by a second person, stock release, concession, overdue equipment and recalibration. Compliance covers approved receipts to date. Its existing API takes a project filter and has no date-range parameter.

The browser suite exercises menu visibility, direct access, denied access, company flag off, interrupted requests and empty searches. The equipment register after the change includes a second instrument to exercise export filtering. Screenshots use full-page capture at the stated viewport.

| Viewport | P524 compliance | P525 equipment | P526 catalogue |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](p524-before-1280.png) / [After](p524-after-1280.png) | [Before](p525-before-1280.png) / [After](p525-after-1280.png) | [Before](p526-before-1280.png) / [After](p526-after-1280.png) |
| 768 × 1024 | [Before](p524-before-768.png) / [After](p524-after-768.png) | [Before](p525-before-768.png) / [After](p525-after-768.png) | [Before](p526-before-768.png) / [After](p526-after-768.png) |
| 360 × 740 | [Before](p524-before-360.png) / [After](p524-after-360.png) | [Before](p525-before-360.png) / [After](p525-after-360.png) | [Before](p526-before-360.png) / [After](p526-after-360.png) |

Visual approval is pending. The briefs identify no approved page-and-device reference. The named prompt, M-QA and floorplan contract documents were unavailable in the checkout. The QA module owner can review the paired captures against the intended reference.

All three routes passed at all three viewport sizes. The pinned baseline passed 3 browser cases. The QA dashboard, inspection and test suites passed 12 browser cases, and the final route suite passed all 3 viewport runs with the additional navigation and recovery assertions. The QA service suites passed 14 tests. Production build, typecheck and changed-file lint passed.
