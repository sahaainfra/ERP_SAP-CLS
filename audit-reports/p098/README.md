# P098 Task

Route `/tasks/task` is available to signed-in users when company flag `ff.eng.p0408` is enabled. The registry declares no permission; the server decides access per task. The person who gave the task, its assignees, its watchers and holders of `tsk.team.view` for the task's project can open it. Anyone else gets 404. Only the person who gave the task, or a holder of `tsk.task.assign`, may change it. Only that person or their delegate may verify it, never the person who did it. The menu entry `Task` (My Work, permission `self`) opens the page without a task. This change adds no role access and no business effect.

Baseline `caa2de7318d343030cae5c7dc28f711a0351b743`. Implementation `2464e5e2c8dae90a5f5bcbe29ae67be8767f3870`.

| Chromium viewport | Baseline | Updated | Result |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) | Pass |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) | Pass |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) | Pass |

The validation state is shown in [after-errors-1280.png](after-errors-1280.png).

## Changes

- **Change the task.** Before saving, the page now checks the title (at least 3 characters, the server's own message), a due date that would be removed, and a due date before the start date. The error summary links to each field and takes focus, and the field is marked invalid. Typed values stay. Before this change, these errors showed twice, with no links.
- **Clearing.** A cleared description is now saved as cleared. Before, the page sent nothing for it and still said "Saved." The server cannot remove a due date, so clearing one is now refused in the form; before, it was silently ignored.
- **Version conflict.** The summary offers "Load the latest version". Fields the person changed keep their values. Fields they did not touch take the newer values, so another person's change is not overwritten. Leaving with unsaved edits asks first, through the shell's existing guard.
- **Change the task from any tab.** The button now opens the Details tab. Before, it did nothing visible from the other tabs.
- **Errors stay in their section.** Checklist, dependency and discussion errors now show only in their own section. Before, a dependency error appeared under the checklist's "New item" field.
- **Duplicate presses.** A second press while a request is in flight now sends nothing. This covers task actions, save, checklist add and toggle, dependency add and remove, comments and people.
- **Accessibility.** Tabs now have `aria-controls`, a labelled `tabpanel`, a roving tab index, and the arrow, Home and End keys. Every button and the Back link are 44 CSS pixels at every width (the × controls were 28 px on desktop).

## Acceptance results

- **Happy path.** The synthetic PM (`fixture-pm`, role PM) opened the direct URL. A task given to `fixture-se`, watched by `fixture-watch` and needing verification showed its number, title, status and priority. The PM edited the title, due date and description and saved, then cleared the description and saved; it read None.
- **Negative validation.** A two-letter title and a cleared due date sent no PATCH request. The summary listed both, and its Title link focused the field.
- **Conflicting version.** A second writer changed the priority to Urgent. Save returned the conflict, and loading the latest version showed Urgent while keeping the edited title, due date and description. Saving again succeeded.
- **Duplicate action.** A double press of checklist Add, with the request delayed by 600 ms, sent one request and added one item (0/3). Retrying Verify through the API after the task was sent back was refused.
- **Limited connectivity.** With the comment request aborted, the discussion showed "Cannot reach the server" and kept the text. Sending again posted it.
- **Return, resubmit, approve.** The assignee started and completed the task through the API. The PM's Send back stayed disabled until a reason was entered, and was then recorded. The assignee completed the task again, and the PM verified it, which closes it (established engine behaviour). The history shows the reopen and its reason. Delegation, escalation and duplicate task sources are covered by the existing `tests/tasks.test.js` cases (T-01 to T-03), which pass.
- **Restricted roles.**
  - The assignee got 403 on PATCH and on verifying their own work.
  - The watcher saw the task with no action buttons, no Change button and no remove controls.
  - The unrelated EMP (`fixture-other`) saw "This task was not found", and the API returned 404.
  - The menu entry opened "No task chosen", and Open My Tasks went to My Tasks.
  - With the company flag disabled, the direct link was gated and the menu entry was gone.
- **Viewports.** At 1280, 768 and 360 wide: no horizontal overflow, keyboard tab navigation worked, all visible buttons were at least 44 px, and the scoped axe scan found zero serious or critical WCAG 2 and 2.1 A/AA violations.

Not applicable: the page has no Excel, print, PDF or import action, and it keeps no server draft. The task service has no draft contract, so only the unsaved-changes guard applies.

## Sources and pending items

The brief, the part 04.08 completion notes, `docs/erp/UI_V3_PAGE_AUDIT.md` and the Form floorplan defaults supplied the criteria. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual score: pending, because no page-and-device reference has been approved; sign-off awaits the owner's approved pair.

Noted for the module owner, not changed here:
- The server cannot clear a due date (`parseTaskUpdate`).
- Verifying a task closes it directly, so the page never offers Close after Verify.
- The PageHeader key facts and anchor tabs from the UI audit (166.6) remain the next dependency.

## Verification

- The production build, TypeScript, ESLint on `src/client/modules/eng` and the changed files, and the Git whitespace check passed.
- 31 selected unit, API, i18n and route-permission tests passed: `tasks`, `documents`, `eng-pack37`, `i18n-lint`, `i18n-words`, `i18n-api`, `client-route-permissions`.
- Chromium ran `e2e/tasks.spec.js`: 8 passed, and 2 mobile repeats were skipped because the P097 and P098 scenarios cover the three viewports.
- `e2e/documents.spec.js` and `e2e/engg.spec.js` passed with one exception. The engg "AC-01 T-01 T-02" comparison case failed once when run after the task specs. It passed alone twice on this build and once on the baseline, and it does not touch this route.
- `tests/design-literals.test.js` adds no new literals from `TaskPage.css`. It still fails on six sibling stylesheets from earlier pages: ApprovalForms, ChannelSettings, ConsentRegister, DelegationsPage, MyTasks and NotificationAdmin.
