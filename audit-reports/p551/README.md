# P551 Permit Approvals

Route `/hse/permit-approvals`. Baseline `143331aec48a85f09542fcc65a8271369c61ec25`. Implementation and regression tests `14385fb28831131a4073fd8f31a2dd6a389f6f24`.

The HSEE opens the page with `hse.permit.approve` and rollout flag `ff.hse.p1902`. The pending service selects submitted permits in the viewer’s company and permit-view scope, orders them by validity start, and returns actionable workflow tasks. Each card links to the permit register record and shows its work, place, risk, validity, requester, worker count and worker evidence problems.

Each decision still posts to `/workflow/tasks/{taskId}/act`. Approve accepts a blank comment. Return and reject require a trimmed reason of at least five characters. The page now focuses the invalid field and associates it with the inline error. Recoverable submission errors keep the comment. Identical retries reuse the workflow idempotency key, including when the server accepted the first request and its response was lost. A conflict refreshes the worklist. All approval effects and audit remain with the existing workflow service.

| Chromium viewport | Synthetic HSEE worklist before | Worklist after |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The browser scenarios exercise an untouched decision, inline validation, successful approval, return and rejection, an interrupted response and replay, empty queue, and permit activation through closure with handback. They verify touch targets of at least 44 × 44 pixels, horizontal overflow, invalid-field focus, record links, menu eligibility and direct access. A site supervisor is denied, and turning off the rollout hides the HSEE menu entry and shows the flag-off state on direct navigation. The page keeps actions in document flow on phones.

On 11 December 2026, the requester approved the P551 desktop, tablet and phone layouts on behalf of the CLS/HSE owner. The supplied brief names the CLS Form floorplan. The separately named prompt contract, module contract, floorplan document and execution guide were unavailable in this checkout. The implementation uses the existing HSE controls and repository UI v3 standard. The shared API helper accepts an optional retry key and retains its existing default for sibling routes.

All three viewport and role combinations above passed. The baseline lifecycle passed three times. The updated verification passed 12 browser cases across permits, camp and ESG, three successful return/rejection cases, and three additional lost-response lifecycle runs. The production build, TypeScript and changed-file ESLint passed. The first parallel service run failed in the sandbox. A serial rerun with local server access passed all 31 tests across permits, incidents, safety, camp and ESG.
