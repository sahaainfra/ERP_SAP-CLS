# P097 My Tasks

Route `/tasks` is available to signed-in users when company flag `ff.eng.p0408` is enabled. Team access additionally requires `tsk.team.view`. The server applies task visibility and company scope to both reads and exports.

Baseline `64cf14dbdf954af50be698d46be4f649feda6d56`. Implementation `077084c7509e2d3410100dce53de7f0b4bef6301`.

| Chromium viewport | Baseline | Updated | Result |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) | Pass |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) | Pass |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) | Pass |

## Acceptance results

- The synthetic PM entered through the direct URL and role menu. Three assigned tasks produced a personal open count of three. Applying priority, text and overdue filters on the phone left one matching task. Back from task detail restored the filtered board. With 26 matching tasks, page two held one row, Next was disabled, and Back restored page two.
- CSV contained the matching high-priority overdue task and excluded both nonmatching records. A simulated failed download showed recovery feedback. CSV, XLSX and PDF then downloaded with their established filenames. The calendar export request carried the first and last dates of its selected month. The service retains the 200-task export limit, due-date order, audit entry and file columns.
- A separate EMP in the same company saw an empty personal list and no team view. The team export endpoint returned 403. Disabling the company flag gated the direct route and removed the menu link. The task regression cases also exercise evidence, checklist completion, discussion, recurrence, escalation, verification, and routing approval.
- The list fit all three viewport widths. Keyboard focus and the 44 CSS pixel target height were verified on the layout control. The scoped list scans found zero serious or critical axe violations under WCAG 2 and 2.1 A/AA.

The brief, repository task management documentation for part 04.08 and existing list floorplan supplied the acceptance criteria. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual sign-off awaits a page and device reference approved by the owner.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. All 19 selected unit and API tests passed. Chromium passed 17 browser cases and skipped one mobile-project repeat because the P097 scenario covers all three viewport sizes.
