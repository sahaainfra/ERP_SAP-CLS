# P573 · Patrol Scan

The form at `/hse/patrol-scan` requires `hse.patrol.scan` and company flag `ff.hse.p1906`. Baseline `9cc059f3` includes the P571 gate. The implementation is `c32dadc4`. The guard holds the registered permission. HSEE and CSUP do not hold it under the standard templates.

| Scenario | Expected outcome |
| --- | --- |
| Untouched form | Badge and checkpoint start empty. The form has no scan results and the submit button is disabled. |
| Invalid checkpoint | Whitespace cannot enable submission. An unknown checkpoint returns an error and the form retains the input. |
| Confirmed scan | The button covers location lookup and submission. Enter submits from the checkpoint field. Success adds one row, preserves the guard badge and returns focus to the cleared checkpoint field. The result table identifies checkpoint, guard, time and status. |
| Interrupted response | After the server records the scan, the browser drops the reply. Retry sends the original coordinates, and one scan remains in the database. Location is optional if the device cannot supply it. |
| Evidence and alerts | The scan, its event and any off-site alert are written in the same transaction. Interrupting the event write leaves zero scans. The service tests cover distance, off-site scans, compliance and missed-checkpoint escalation. |
| Permissions | The guard can open the form through the menu and direct link. CSUP cannot. Disabling the flag removes the guard's menu entry and blocks direct access. |

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The form uses the existing badge and QR inputs. The action stays in normal page flow on phone. Retry state lasts for the current form session. The W03 form pilot, W09 handover, and part 19.06 discovery and completion records provided the available contracts. The separate prompt contract and execution guide were unavailable. Visual approval awaits the CLS page owner.

## Verification

All three baseline browser scenarios passed. The production build, TypeScript, ESLint and all 71 HSE service tests passed. The final security suite passed all six cases, including the visitor export grant and scan rollback checks. All 21 browser regression scenarios passed, followed by all 15 final route checks across desktop, tablet and phone. Both routes returned HTTP 200 on the private preview.
