# P080 Approval Task

The My Work menu opens `/approvals/task`. With no task selected, it offers a link back to My Approvals. An inbox row opens `/approvals/task?id=<taskId>`. The registry uses `ff.eng.p0403`, and the menu entry uses `self`. The service checks the current company, the user's participation and their authority to act on this step.

Baseline `bc02fdbb` includes the P079 inbox work. Implementation `4ba28c70`. The W02 handover, 04.03 discovery and completion records, and W03 list and object references supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable in the workspace.

## Scope and verified behavior

| Scenario | Expected and observed |
| --- | --- |
| Filled and empty entries | The PM followed the inbox link to a submitted pump maintenance request. The heading, requester, current step, status, due time, risk information and evidence come from that task. The bare menu entry displayed “No task chosen” and led back to the queue. |
| Authorization | The PD maker saw a read-only task. An unrelated SK requester received the missing-task state with no record details. Disabling the company flag removed the menu entry and blocked the PM's direct link. |
| Workflow detail unavailable | A simulated 503 from the instance endpoint displayed Retry. After connectivity returned, retry loaded the decision controls on the same task. |
| Decision submission | Two immediate Approve clicks produced one request. A simulated 503 preserved the comment. Retrying approved the task, removed the action and displayed the comment in History. The shared TaskCard retains its existing action payload, task version and policy checks on both the task and instance pages. |
| Phone link | Two immediate link requests from the UI produced one issued link. Its display fit the phone width and disappeared after the task was decided. The existing browser scenario exercised link redemption and replay. Service tests covered expiry and reauthentication above threshold. |
| Section navigation | End selected Attachments, which reported the empty state. Left Arrow moved focus and selection to History, which included the submission. Evidence, Document, History and Attachments share a named tab panel. |
| List and output scope | The inbox owns search, sort, paging and bulk selection. Its Back test opened the task from a filtered second page and restored the inbox. This detail page offers task decisions and secure-link issuance. There is no task-level spreadsheet import, export, PDF or print action. |

The task reads evidence from `GET /workflow/tasks/:id/evidence` and history, attachments and decision permissions from `GET /workflow/instances/:id`. Approval actions post to `/workflow/tasks/:id/act`. Link issuance posts to `/workflow/tasks/:id/links`. The route now scopes cached reads and local state to the current task and identity. Evidence providers, attachment access, version checks, audit records and decision policy continue to run on the server.

## Browser evidence

Each capture shows the same synthetic request as its eligible PM approver with the feature flag enabled. Links open full-page images.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Phone, 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| Tablet, 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| Desktop, 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The production build, typecheck and changed-file ESLint passed. All 42 document, operations and workflow service tests passed, including delegation, escalation, document revisions and import validation. The populated task fit all three viewports and returned zero serious or critical axe findings for WCAG 2.0 and 2.1 A/AA. The first accessibility harness attempted inline script injection and was blocked by the application's content security policy. The repository's browser evaluation method ran successfully with the policy enabled.

All nine focused browser checks passed. The broader document, engineering, inbox, workflow and task-route crawl passed 29 checks with 11 configured skips.

Visual sign-off is pending owner review of the P080 screenshots. No approved P080 device reference was supplied.
