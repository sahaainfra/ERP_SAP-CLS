# P133 Auto Groups

The registered route is `/admin/auto-groups`. It requires `msg.autogroup.view`, and the flag is `ff.msg.p0504`. The floorplan is Form.

Who holds the permissions:
- **`msg.autogroup.view`:** SYSADM, ITADM, AUD and DIR.
- **`msg.autogroup.edit`:** SYSADM. A change is maker-checker: it is approved by a second person through workflow `MSG_AUTOGROUPS`.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p133-before-1280.png) | [After](p133-after-1280.png) |
| Tablet 768 × 1024 | [Before](p133-before-768.png) | [After](p133-after-768.png) |
| Phone 360 × 740 | [Before](p133-before-360.png) | [After](p133-after-360.png) |

The baseline is `ec0275b4`.

## Hooks and services traced

- `useQuery(['comm','rules'])` calls `comm.rules` → `GET /msg/auto-group-rules`. It returns the active rules, the pending rules, the history, the groups and `canEdit`.
- `comm.proposeRules` → `POST /msg/auto-group-rules/changes`. The key is required (`idempotentRequired`), and the validation is `parseRules`.
  - A rule outside the company scope needs a number.
  - A team or discipline rule needs a name and role codes matching `^[A-Z][A-Z0-9_]{1,19}$`.
  - A project, site or department group is for its own kind or for the company.
  - The reason needs 5 or more characters.
  - The server answers 409 when a change is already waiting.
- `comm.syncGroups` → `POST /msg/auto-group-rules/sync`, which needs edit permission.

## Baseline findings

- **Validation:** none on the client. **Send for approval** was disabled until the reason had 5 characters, and server errors such as `rules.3.title` showed only as one line.
- **Lost answers:** every press used a fresh key, so a lost answer then a second press could make two versions.
- **Refresh errors:** any refresh error, including a background one, replaced the whole form and lost the typed rules.
- **No progress:** Run now and Send showed no progress.
- **Unlabelled controls:** the "On" checkboxes and the "Remove the rule" buttons were repeated with no rule number. Rules had no heading.
- **No read-only note:** a viewer without edit permission got no explanation.
- **Targets:** checkboxes were 13 px and the Remove buttons 28 px.

## Changes

- **Checks before sending:** the page runs the server's rules first and lists every problem in one `ErrorSummary` ("Rule 4, roles: Not a role code: P.M."). Its links focus the field.
  - Server paths such as `rules.N.roleFilter.K` map to the same entries.
  - Values are kept.
- **One key per body:** sending again after a lost answer makes one version.
- **Change already waiting (409):** the page fetches the pending change from the server, shows it, and keeps what was typed.
- **Refresh errors:** a failed refresh keeps the form and says how old it is.
- **Rules:**
  - Each rule is a named group ("Rule n") with labelled controls ("Rule n is on", "Remove rule n").
  - The kind, scope and status names are translated.
  - "Sent (IST)" is shown in the history.
- **Buttons and notices:**
  - **Discard my changes** appears when something changed.
  - Send and Run now show their progress.
  - Notices take focus.
- **Read-only note:** shown to viewers without `msg.autogroup.edit`.
- **Leaving:** the unsaved-changes guard asks before leaving with changes.
- **Targets:** 44 px, with 1.5 rem checkboxes. On a phone the buttons stack in the flow.
- **Language:** all new text is in English and Hindi.

## Acceptance checks (`e2e/announcement-pages.spec.js`, "P133")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu at all three sizes | SYSADM `p133-adm` | on | 3 rules, "Rule 1" group; no overflow, 44 px targets, zero axe violations | Pass |
| Negative validation | SYSADM | on | Summary focused with 5 entries (scope kind, number, name, role code, reason); the link focuses `#f-rules-3-title`; nothing pending on the server | Pass |
| Duplicate action after a lost answer | SYSADM | on | The send reaches the server, its answer is lost; values kept; sending again gives "Version 2…" (focused) and exactly one pending version of 4 rules | Pass |
| Conflicting change | SYSADM `p133-adm2` | on | A second window edited before version 2 was sent: Send gives "already waiting for approval", shows version 2 and keeps the reason and the unticked rule | Pass |
| Run now | SYSADM | on | "Done: n group(s) checked…" | Pass |
| Read-only role | AUD | on | Read-only note; no Send or Run now | Pass |
| Restricted role | SE | on | Permission screen, no menu entry; the server refuses `sync` with 403 | Pass |

The existing `e2e/comcenter.spec.js` approval scenario passes on desktop and phone.

## For the module owner

- **Pickers:** "Number of that project, site or department" is a raw id. A lookup picker needs scoped lookups for sites and departments in this form.
- **Discipline groups:** the server accepts a `DISCIPLINE` rule scoped to one project. Whether that should be allowed is a product decision.

No role access or business effect was added. Visual approval is pending a page-owner review.
