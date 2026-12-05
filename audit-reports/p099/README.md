# P099 New Task / Senior Instruction

Route `/tasks/new` is available to signed-in users when company flag `ff.eng.p0408` is enabled; the registry declares no permission, which matches the intended access. Anyone may make a task for themselves. Two parts are gated, both in the form and on the server:
- `tsk.task.assign` shows "Give it to" and allows giving a task to someone else.
- `tsk.instruction.create` shows the "Senior instruction by topic" tab and allows raising one.

Templates grant both to DIR, PD, PM, CFO, PROCMGR, COMMGR and HRMGR. The menu entry `New Task / Senior Instruction` (My Work, permission `self`) opens the route. This change adds no role access and no business effect.

Baseline `c00dc3e` (P098 report commit). Implementation `f7e064e509110d18dd505b09eba39b7328020dc4`.

| Chromium viewport | Baseline | Updated | Result |
| --- | --- | --- | --- |
| 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) | Pass |
| 768 × 1024 | [Before](before-768.png) | [After](after-768.png) | Pass |
| 360 × 740 | [Before](before-360.png) | [After](after-360.png) | Pass |

The validation state is shown in [after-errors-1280.png](after-errors-1280.png).

## Changes

- **Draft scope.** The device draft was kept under one key, `erp.task.draft`, that every person and company on the device shared. Another person on a shared device would get the previous person's title, description and assignee. The draft is now keyed by company and user. The old shared key is removed on load, because its owner cannot be known. A blank form keeps no draft. A restored draft says so, and "Clear the form" starts again. The chosen mode (task or instruction) is restored with the draft. If the identity changes while the page is open, the form loads that person's own draft and never writes the form on screen under the new key.
- **Validation and error summary.** "Make the task" was disabled with no explanation until the title had 3 characters. It is now enabled, and the form checks the server's own rules before sending:
  - a title of at least 3 characters
  - a topic in `safety.ppe` form
  - at most 50 checklist items of 300 characters each
  - a repeat interval from 1 to 52
  - a due date when the task repeats

  The summary links to each field and takes focus, and fields are marked invalid. Server field errors land on their fields: `assignees.0` on "Give it to", `recurrence.*` on the interval. Values stay.
- **Duplicate and retried submits.** A second press while sending sends nothing. Each request carries an idempotency key tied to its content. If the answer is lost after the server made the task, sending again repeats the same key, the server replays its answer, and only one task exists. Changing the form gives a new key.
- **Instruction preview.** A failed routing preview is now reported ("Where it goes could not be worked out…"). Before, it showed the "enter a topic" hint as if nothing had been typed. While it works out the route, it says so.
- **Hidden fields.** An assignee is sent only if the person currently holds `tsk.task.assign`.
- **Accessibility.** The mode tabs now have `aria-controls`, a labelled `tabpanel`, a roving tab index and arrow, Home and End keys. Every button, the Cancel link and both checkbox labels are 44 CSS pixels tall. The action row is not pinned on the phone, because it would sit over the bottom dock.

## Acceptance results

All results are for the synthetic PM (`p99-pm`, role PM), in a company with one routing-matrix row (`safety.ppe` to Safety, role SE, fallback `p99-se`).

- **Untouched draft.** An unchanged form stored nothing and restored nothing after reload.
- **Negative validation.** An empty title, a weekly repeat with no due date and an interval of 60 sent no request. The summary listed all three and its Title link focused the field. The description typed earlier stayed.
- **Draft scope.** The PM's title survived a reload with the restored notice. In the same browser storage, EMP `p99-emp` saw an empty form with no notice, and a planted legacy draft was deleted, not applied. Returning as the PM restored the PM's draft.
- **Valid submit with a lost response.** The PM entered a task for `p99-se`: due in 4 days, every 2 weeks, two checklist items, evidence needed. The first answer was dropped after the server processed it. The form said "Cannot reach the server" and kept every value. A double press then sent a single request with the same idempotency key, and the page opened the task. Exactly one such task exists. It repeats every 2 weeks and names `p99-se`. The draft was cleared.
- **Instruction.**
  - An aborted preview showed the routing error.
  - A valid topic previewed `p99-se`.
  - An invalid topic ("Safety PPE") was refused in the form with the server's wording.
  - Sending opened a task routed to `p99-se`, marked as an instruction from a senior.
  - The existing FR-05 case still shows the server's refusal when no matrix row covers the topic.
- **Restricted role.** EMP `p99-emp` saw "A task for yourself.", with no mode tabs and no "Give it to". The API refused EMP an instruction (403) and a task for another person (403). EMP made a task for themselves through the form.
- **Menu and flag.** The menu entry opened the route. With the company flag disabled, the direct link was gated and the entry was gone from the menu.
- **Viewports.** At 1280, 768 and 360 wide: no horizontal overflow, keyboard mode switching worked, controls were at least 44 px, and the scoped axe scan found zero serious or critical WCAG 2 and 2.1 A/AA violations.

Not applicable: the page has no Excel, print, PDF, import or approval action. The return, resubmit, approve and verification flow happens on the Task page and was accepted in P098.

## Sources and pending items

The brief, the part 04.08 completion notes, `docs/erp/UI_V3_PAGE_AUDIT.md` and the Form floorplan defaults supplied the criteria. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual score: pending, because no page-and-device reference has been approved.

Recorded for the module owner, as a separate acceptance plan:
- **Move the form to server drafts.** The platform has server drafts (`useDraft`, `/ui/drafts`, My Drafts). Using them would add cross-device drafts and My Drafts entries, which is new behaviour.
- **Next dependency.** Server drafts for this form need a form code and a resume route in My Drafts.

## Verification

- The production build, TypeScript, ESLint on `src/client/modules/eng`, `src/client/platform/tasks` and the changed files, and the Git whitespace check passed.
- 31 selected unit, API, i18n and route-permission tests passed.
- Chromium ran `e2e/tasks.spec.js`, `e2e/documents.spec.js` and `e2e/engg.spec.js` together twice: 19 passed and 3 skipped each time (the mobile repeats of the P097, P098 and P099 scenarios, which cover the three viewports themselves). The baseline capture mode of the P099 scenario still passes on the new build.
- `tests/design-literals.test.js` adds nothing from `NewTask.css`. It still fails on the same six sibling stylesheets recorded in P098.
- `iam_users.username` appears to be unique across companies, so the P099 scenario uses its own `p99-*` fixture names; reusing P098's names silently skipped the users.
