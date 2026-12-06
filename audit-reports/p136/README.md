# P136 Policy Editor

The registered route is `/collab/policies/edit`, permission `pol.policy.create`, flag `ff.msg.p0505`. The floorplan is Form. Only the owner may edit a draft; a version in approval or in force is read-only.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p136-before-1280.png) | [After](p136-after-1280.png) |
| Tablet 768 × 1024 | [Before](p136-before-768.png) | [After](p136-after-768.png) |
| Phone 360 × 740 | [Before](p136-before-360.png) | [After](p136-after-360.png) |

The baseline is `1edf5ba2`. The after captures show a new policy after a refused save.

## Hooks and services traced

- `GET /pol/policies/:id`; `POST /pol/policies` (create, now with a key made from the body); `PUT /pol/versions/:vid` with `version` (optimistic; 409 "This draft was changed elsewhere"); `POST /pol/versions/:vid/submit` (idempotency required; the key is fixed per version).
- `POST /pol/policies/preview` (live recipient count); `POST /pol/requirements` (add), `DELETE /pol/requirements/:id`, `POST /pol/requirements/:id/convert` (keys added).
- The server's submit checks (`checkContent`): text ≥ 20 characters, effective date not in the past (IST), review date after it, someone it applies to, what changed from version 2.

## Baseline findings

- Errors were one line; a save with a short title or a bad quiz was refused by the server only, with nothing linked to a field.
- A 409 from a draft saved elsewhere showed a message but no way forward, and autosave kept failing silently.
- Send for approval and Cancel used browser confirm dialogs. Create had a fresh key per press (a lost answer could make two policies).
- The quiz sent the right answer's index before blank options were removed, so a blank first option shifted the right answer.
- Tabs had no panels; tab chips 32 px, toolbar buttons 27–35 px, checkboxes 13–24 px; requirement remove had no error handling.

## Changes

- An error summary, focused, linking to each field (title, text, dates, days, who it applies to, site numbers, pass mark, each question). Saving checks what the server checks on save; sending also checks what the server checks on submit. Values stay.
- A draft saved elsewhere: a notice keeps the typed values and offers **Load the saved draft**; autosave pauses. A status line says when the draft was saved, or that autosave failed.
- Sending for approval is asked on the page (with the number of recipients); Cancel uses the shared unsaved-changes guard.
- Stable keys for create, update, submit, revise, add, convert; busy labels; "No answer arrived…" for a lost answer.
- The right answer is re-indexed after blank options are dropped.
- Tabs with panels, arrow keys and the tab in the address; 44 px targets, 1.5 rem checkboxes and radios in 44 px labels.
- Shared fix: `ErrorSummary` took focus on every render of a page that built `formError` inline, pulling focus away from the field being corrected after each key press. It now moves focus only when what it says changes (affects P134 and seven earlier pages).

## Acceptance checks (`e2e/policy-pages.spec.js`, "P136")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the register, three sizes | HRMGR `p136-hr` | on | No overflow, 44 px, zero axe | Pass |
| Negative validation | HRMGR | on | Summary focused; link focuses the title; review before effective and an unfinished question listed; values kept; typing keeps focus | Pass |
| Lost answer | HRMGR | on | Saving again makes one policy (server total 1) | Pass |
| Submit checks | HRMGR | on | Text and "who it applies to" listed before sending; confirmation shown; Keep editing closes it | Pass |
| Conflicting version | HRMGR | on | Saved elsewhere: conflict notice, typed title kept; loading shows the other title | Pass |
| Send for approval | HRMGR | on | Confirmed on the page; register opens; server status IN_APPROVAL | Pass |
| Not the owner | HRMGR `p136-hr2` | on | Someone else's draft read-only, no Save | Pass |
| User without manage | AUD | on | Page refused; `POST /pol/policies` is 403 | Pass |

`e2e/policies.spec.js` now presses `pe-submit-confirm` after `pe-submit`.

## For the module owner

- New capability: the editor checks the submit rules before sending; the server remains the authority.
