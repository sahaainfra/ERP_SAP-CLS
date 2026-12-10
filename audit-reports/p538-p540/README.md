# QA dashboard, concrete control charts and quality ratings

Baseline `70d088e56ec4a8061684223f0b89c74fc843e414`. Implementation `663e4a7c6f81d1fa8dd75a366ee425a4c113aaa7`. The company flag is `ff.qa.p1807`. Views use `qa.dashboard.view`, while CSV and PDF downloads use `qa.dashboard.export`.

| Route | Role and fixture | Expected outcome |
| --- | --- | --- |
| P538 · /qa/dashboard | PM, three inspection requests, one open NCR and six cube results | First-time approval is 66.7%, cube failures are 16.7%, and the Open NCR drill lists one record. In an empty project the open count is zero and the approval percentage is unavailable. A failed request retains the selected project for retry. The scoped KPI CSV and dashboard PDF download. |
| P539 · /qa/control-charts | QCMGR, six M25 subgroups of three cubes | Three samples breach a limit. The supplier filter gives three samples, whose chart means and sample identifiers match the table and CSV. The chart shows the tested date range and numeric control limits. |
| P540 · /qa/ratings | QCMGR, one subcontractor and two suppliers | The subcontractor scores 90. Switching to suppliers shows two rows with Yash first. The CSV includes Yash, the table identifies the period, and selecting an empty project clears the results. |

The PD fixture can view ratings. QCE lacks the route permission. The browser acceptance checks include role-aware navigation, direct URLs, disabled rollout, keyboard focus, download failure recovery and horizontal overflow. Service checks include scope isolation, an inclusive one-day reporting window, control-limit arithmetic and the register drill count. The inspection and test suites cover signed approval, failure handling, calibration and stock release.

| Viewport | Dashboard detail | Control charts | Supplier ratings |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](p538-before-1280.png) / [After](p538-after-1280.png) | [Before](p539-before-1280.png) / [After](p539-after-1280.png) | [Before](p540-before-1280.png) / [After](p540-after-1280.png) |
| 768 × 1024 | [Before](p538-before-768.png) / [After](p538-after-768.png) | [Before](p539-before-768.png) / [After](p539-after-768.png) | [Before](p540-before-768.png) / [After](p540-after-768.png) |
| 360 × 740 | [Before](p538-before-360.png) / [After](p538-after-360.png) | [Before](p539-before-360.png) / [After](p539-after-360.png) | [Before](p540-before-360.png) / [After](p540-after-360.png) |

Visual sign-off is pending with the QA module owner. The briefs identify no approved page-and-device reference. The named prompt contract, module contract and written floorplans were unavailable in the checkout.

All three reports passed on all three viewports. The baseline passed 3/3 browser runs, the broader regression passed 9/9 browser cases and 19/19 service tests, and final report acceptance passed 3/3 browser runs. Production build, typecheck and changed-file lint passed. Dashboard entry captures are available for [desktop](dashboard-entry-1280.png), [tablet](dashboard-entry-768.png) and [phone](dashboard-entry-360.png).
