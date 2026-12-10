# P528 Raise NCR acceptance

The form at `/qa/ncrs/new` requires `qa.ncr.create` and the company flag `ff.qa.p1804`. The baseline was the local P527 checkpoint `6b671aa081d99d035b0589f6d5f55a637baf4c06`. The final implementation and browser test commit is `955b2b6266420dbcfcab9341dc2d9c2af2fe52ee`. This change uses the existing NCR options, source prefill, create and file upload services. Raise creates an open NCR, followed by attachment upload.

| Browser scenario | Expected outcome |
| --- | --- |
| Untouched form and negative validation | Opening the form writes no record. Submitting an empty form focuses the error summary and identifies the missing fields. A server validation error keeps the draft editable, including the staged files. |
| Dependent fields and sources | Changing project clears the previous site. Changing responsibility clears the previous party. QCMGR can open a failed inspection by deep link and the form fills in its project, severity and description. |
| Restricted access and options | The QCE menu and direct URL expose the form. SE cannot open it or see its menu entry. Company rollout off blocks both. Empty project options explain why Raise is disabled. A failed options request offers retry. |
| Duplicate submission and photos | If the create response is lost after the server has created the NCR, Retry sends the same key and payload. With two selected photos, a lost response after storage of the second photo is recoverable. Retry skips the confirmed first photo and accepts the service’s same-content confirmation for the second on this NCR. The register contains one NCR after recovery. |
| Approval chain | The NCR proceeds through corrective action, rectification, a signed re-inspection and independent QCE and QCMGR closure approval. The service regressions cover failed inspection origins, closure holds, concession rules and the separate test and calibration workflow. |

The form keeps the draft and retry state in the current page session. Reloading starts a fresh form. The submit action remains in the document flow above the shell's bottom spacing.

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet, 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone, 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The screenshots show a synthetic QCE draft before submission. Visual sign-off is pending with the QA module owner. The brief identifies no approved device-specific reference. The named prompt contract, module contract and written form floorplan were unavailable in the checkout.

All three viewport scenarios passed on the final revision. Each resulting NCR had exactly two attachments with distinct content hashes. Baseline browser runs passed 3/3, QA service tests passed 18/18, and the broader QA browser run passed 12/12. The production build, typecheck and changed-file lint passed. During acceptance, the site selector was corrected to target the form combobox and the upload recovery test led to handling duplicate-file confirmation.
