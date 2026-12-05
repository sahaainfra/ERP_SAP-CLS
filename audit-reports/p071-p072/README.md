# Workflow Monitor and Workflow Instance

The baseline was `1978514e7cf0a156b24a28a2ca47bb39ff4131f7`. The implementation is `e6246741d3ea43bbef5e8b277f67b081c5a6958f` on branch `p071-p072/workflows`. Both W02 / M-ENG routes use `ff.eng.p0401`.

| Route | Role and expected outcome | Result |
| --- | --- | --- |
| P071 `/admin/workflows/monitor` | An auditor with `eng.workflow.view` opens the report from the menu or direct link. A single submitted sample document gives one running workflow, including on the last selected date. A future start date gives zero. Filtered CSV and XLSX contain the same count. | Passed. An interrupted export showed an error and the auditor retried it. A storekeeper without monitor permission received a denial. |
| P072 `/workflow/instance` and `?id=…` | The project manager opens My Approvals or a task link, sees the current step, corrects an invalid decision and retries a failed document lookup without retyping the ID. The maker can resubmit a returned workflow. | Passed. A second approver completed the approval. An unrelated storekeeper received the same unavailable-record response as for a missing approval. |
| Both routes | Turning off the company flag blocks both direct links. | Passed. |

The fixture used an isolated company, a PD maker, a PM approver and an AUD report viewer. Browser captures and checks used the same record at each viewport. Both pages fit within the document width. The focused report date control and approval action each measured at least 44 CSS pixels high. Scoped axe scans found zero serious or critical WCAG 2.1 A/AA violations in these states.

| Size | Monitor | Instance |
| --- | --- | --- |
| 1280 × 800 | [Before](before-monitor-1280.png) · [After](after-monitor-1280.png) | [Before](before-instance-1280.png) · [After](after-instance-1280.png) |
| 768 × 1024 | [Before](before-monitor-768.png) · [After](after-monitor-768.png) | [Before](before-instance-768.png) · [After](after-instance-768.png) |
| 360 × 740 | [Before](before-monitor-360.png) · [After](after-monitor-360.png) | [Before](before-instance-360.png) · [After](after-instance-360.png) |

The briefs and the repository's report and form floorplan screenshots supplied the design guidance. The separate prompt contract, M-ENG contract and execution guide were unavailable. The reviewer approved both routes at all three sizes on 2026-12-05.

The production build, typecheck, changed-file lint and 37 workflow, scope, document and engineering tests passed. An early browser check timed out on an exact filter label. The corrected test selects the report's document-type combobox, verifies the resulting totals and downloads both report formats.

The final workflow, document and engineering browser run passed 19 cases and skipped seven cases assigned to a different viewport. Ten additional Excel tests passed, including row validation, scoped exports, failed commits and retry behavior. Both route checkpoints are complete.
