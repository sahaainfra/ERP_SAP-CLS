# P111 Generated Documents

The reviewer approved the desktop, tablet and phone views of `/documents/generated`. The screenshots use an ACCMGR account and one synthetic approved tax invoice. Baseline `34b6e5f`. Implementation `5d21d76`.

| Viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The log uses permission `tpl.document.view` and flag `ff.eng.p0411`. The export shares the log’s filters, ordering and visibility rules. A 500-document background job exported all 500 rows to CSV. Selecting a different job excluded all 500. The existing columns, formats and audit event are retained.

The route checks cover direct and menu navigation, PDF opening, generating a version with a reason, delivery retry after a lost response, downloads in three formats, restricted roles and the disabled flag. Keyboard focus, a 44px primary export control and viewport overflow were checked at all three sizes. Scoped axe scans found zero serious or critical WCAG 2 A/AA or 2.1 A/AA violations.

The supplied brief and the repository’s [Form floorplan](../w03/floorplans/form-SYSADM-mobile.png) informed the review. The standalone prompt contract, module contract and execution guide referenced by the brief were unavailable in the checkout. The server regression run passed all 56 tests.
