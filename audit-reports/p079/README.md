# P079 My Approvals

The My Work menu and the direct URL open `/approvals`. The route registry gates the page with `ff.eng.p0403` and declares no additional permission. The workflow service determines which tasks the current user may act on in the active company, including delegated tasks. The list shows document and step, project, amount, requester, age, due state and risk flags. Each document links to its approval task.

Baseline `038e9b0a`. Implementation `db0c882d`. The W02 and 04.03 records and the W03 list floorplan supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable in this checkout.

## Acceptance results

| Check | Observed outcome |
| --- | --- |
| Filters, counts and Back | A PM had 27 pending approvals. Searching for Cable matched 26. Amount ordering placed Cable 1 on page two. Opening its task and returning restored the page, search and order. |
| Decision and pagination | Two rapid confirmation submissions produced one request. A simulated 503 kept the selection and comment. A successful retry approved one task, reduced the overall pending count to 26 and returned the filtered list to its remaining 25 rows. The service continues to report partial approvals and policy refusals per task. |
| Private saved variants | Failed creation retained the typed name. Failed deletion retained the selected variant. Retrying each operation succeeded. |
| Access and recovery | The PD maker and an unrelated PD requester each saw an empty inbox. A PM saw the assigned task through the menu. A failed inbox read displayed Retry and recovered after connectivity returned. Switching to an empty company cleared the rows. With the flag disabled, the direct route showed the disabled state and the menu omitted the entry. |
| Phone and keyboard | Labeled cards fit the phone viewport. The filter sheet uses a native dialog. During testing, Escape in the search field cleared its text and left the sheet open. The corrected behavior preserves the search, closes the sheet and restores focus to the opener. Interactive filter controls and selection labels use the 44px touch target. |

The inbox reads filtered rows and totals from the workflow API, with 25 rows per page. Summary counts describe the user's overall queue. Decisions use the existing bulk decision endpoint and its per-task policy and audit behavior. Saved variants use the private workflow.inbox list at `/ui/saved-views`. Import, Excel, PDF and print actions are outside this route's existing contract.

## Browser evidence

The PM fixture has two pending sample documents, one flagged as an emergency. The flag was enabled for all captures.

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Phone, 360 × 740 | [Inbox](original/mobile.png) | [Inbox](updated/mobile.png) · [Filter sheet](phone-filters.png) |
| Tablet, 768 × 1024 | [Inbox](original/tablet.png) | [Inbox](updated/tablet.png) |
| Desktop, 1280 × 800 | [Inbox](original/desktop.png) | [Inbox](updated/desktop.png) |

The production build, TypeScript and changed-file ESLint passed. All 42 document, operations and workflow service tests passed, including revision access, return and resubmission, delegation, escalation and bulk-policy enforcement. The broader inbox, workflow, document, engineering and route-crawl browser run passed 23 checks with 11 configured skips.

All 15 focused Chromium checks passed across the three sizes, covering nine behavioral scenarios, three screenshot captures and three accessibility checks. The populated inbox at each size and the open phone filter sheet had zero serious or critical axe findings under WCAG 2.0 and 2.1 A/AA.

Visual sign-off for these P079 screenshots is pending owner review. No approved P079 device reference was supplied.
