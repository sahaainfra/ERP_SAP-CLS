# P541 Inspections register

Route `/qa/inspections` uses permission `qa.inspection.view` and company flag `ff.qa.p1801`. The baseline was the local P538–P540 checkpoint `5bb9bf91e413089bc8029504fd32781ab5de5043`. Implementation commit `66e838b834aa591fd6864c00c9c3b9d42f3b18b5`.

| Scenario | Expected result |
| --- | --- |
| Register navigation | QCE sees the menu entry and can open an inspection from a filtered register using the keyboard. Back restores the search. A search with no matches shows zero results. |
| Export and paging | A 103-inspection search spans five pages of 25 or fewer. The final three list records match the end of the sorted inspection CSV. The generic CSV exports all 103, and a selected-ID export returns one row in CSV, XLSX and PDF. |
| Permissions and rollout | PD sees the records with view-only controls. CFO sees the permission state via direct URL and has no menu entry. Disabling the flag blocks the register and hides its menu entry. |
| Recovery | A failed list request can be retried. The filtered inspection CSV downloads on a second attempt after a simulated disconnection. |
| Signed inspection | The inspector submits a failing reading. The detail retains the failed question and its verdict after QCMGR approval. The inspection workflow also exercises offline draft replay and PDF printing. |

| Chromium viewport | Baseline | Updated register |
| --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Screenshots show the QCE register after approval of a synthetic inspection. The QA module owner’s visual sign-off is pending. The brief identifies no approved page-and-device reference. The named prompt contract, module contract and written list floorplan were unavailable in the checkout.

All three viewport checks passed for the register. The baseline passed 3/3 browser cases, QA regression passed 9/9 browser cases and 20/20 service tests, and the expanded multi-format export test passed separately. Production build, typecheck and changed-file lint passed.
