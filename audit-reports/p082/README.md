# P082 Field approvals

The My Work entry “Approvals (phone)” opens `/field/approvals` under the company flag `ff.eng.p0403`. The menu uses `self`. The workflow service selects assigned and delegated tasks and authorizes each decision. The mobile inbox requests up to 50 pending tasks in urgency order. Opening a card requests its evidence, including risk flags and unmasked metrics. Approve, Reject and Return post to the existing task action endpoint with the task version.

Baseline `86a41637`. Implementation `a68eae12`, conflict fixture correction `c332f1d2`. The W03 form reference and 04.03 module discovery supplied the design context. The standalone prompt and module contracts were unavailable in the workspace.

## Acceptance

| Check | Expected outcome |
| --- | --- |
| Maker and unrelated requester | The PD maker and unrelated SK user see an empty queue. The assigned PM sees the request through My Work. Disabling the flag blocks the direct route and hides the menu entry. |
| Reason entry | Opening Reject or Return focuses the labeled reason field. An untouched or short reason disables submission. Decisions stay in the form flow above the page footer. |
| Offline and conflict recovery | Offline disables submission. Two immediate submit events produce one request. An HTTP 409 surfaces an alert, refreshes evidence and retains the reason. A successful retry returns the document and removes the task from the PM's queue. |
| Cancel and approve | Canceling a rejection discards its reason. The subsequent one-tap approval sends no comment. |
| Supported outputs | The route records versioned workflow decisions. Draft persistence, export, print and import belong to other routes. |

## Browser evidence

These full-page Chromium captures show the same synthetic pump maintenance request in the PM's reject form with the flag enabled.

| Viewport | Original | Updated |
| --- | --- | --- |
| Phone, 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| Tablet, 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| Desktop, 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

The production build, typecheck, changed-file lint and all 42 service tests passed. All nine focused browser checks passed across the three viewports. The reject form fit each width and had zero serious or critical WCAG A/AA axe findings. The document, engineering, inbox and route crawl regression results were 5 skipped, 17 passed (2.1m). The initial conflict fixture omitted the API error code and produced the generic HTTP error message. The corrected fixture exercises the standard response envelope.

Visual sign-off is pending owner review of the P082 screenshots.
