# P132 New Announcement

The registered route is `/collab/announcements/new`. It requires `msg.announcement.send`, and the flag is `ff.msg.p0504`. The floorplan is Form.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p132-before-1280.png) | [After](p132-after-1280.png) |
| Tablet 768 × 1024 | [Before](p132-before-768.png) | [After](p132-after-768.png) |
| Phone 360 × 740 | [Before](p132-before-360.png) | [After](p132-after-360.png) |

The baseline is `ec0275b4`. The after captures show the error summary of an empty form with one quiz question.

## Hooks and services traced

- `fetchLookup('iam/projects')` and `fetchLookup('iam/departments')` fill the place pickers.
- `comm.audience` → `POST /msg/announcements/audience` gives the live count. It is debounced by 300 ms, and the server applies `mayAnnounce` scope.
- `comm.createAnnouncement` → `POST /msg/announcements`. The validation is `parseAnnouncement`: title and text of 3 or more characters, an audience, a quiz of 2–5 options with the right answer among them, and times.
- `comm.updateAnnouncement` (new client method) → `PUT /msg/announcements/:id`. Only a draft can be updated, and the request needs its version.
- `comm.publishAnnouncement` → `POST /msg/announcements/:id/publish`. It publishes now, or schedules when the time is still to come.
- `useUnsavedGuard` from the forms framework asks before leaving with changes.

## Baseline findings

- **Send buttons:** Publish and **Save as a draft** stayed disabled until the form was valid, with no explanation of what was missing.
  - Server field errors had no summary.
  - Quiz and audience errors had nowhere to show.
- **Times:** the `datetime-local` value was sent without a zone, so the server read it in its own zone. On a UTC host, which is how the test and CI servers run, 09:00 India time was stored as 09:00 UTC, which is 14:30 IST.
- **Duplicates:** create and publish were separate requests, each with a fresh key. A publish that failed after the create left a draft, and pressing Publish again made a second announcement.
- **Audience count:** a failed count stayed at "Counting…" forever.
- **Cancel:** it used `window.confirm` and wasn't tied to the shell's unsaved-changes guard.
- **Targets:** checkboxes were 13 px (24 px on a phone), and the department checkboxes had no test hook.

## Changes

- **Checks before sending:** the page runs the server's checks first and lists every problem in one `ErrorSummary`. Its links focus the field.
  - The checks cover title, text, audience, site numbers, each question and its options, a right answer that is filled in, a publish time in the past, and an expiry in the past or before the publish time.
  - Server field errors, such as `audience.*` or `quiz.N.correct`, are mapped to the same entries.
  - Values are always kept.
- **India time:** the `When` times are labelled India time, and the page sends them with `+05:30`.
- **One key per body:**
  - When the create succeeded but publishing failed, Publish again publishes that same draft. If the form changed in between, the draft is updated first with its version.
  - With no connection the page says "nothing was sent", or "saved as a draft but not published".
- **Audience count:** the count shows the server's refusal or the offline state instead of "Counting…".
- **Leaving:** **Cancel** goes through the shell. An untouched form leaves without a question; with changes, the shell asks.
- **Buttons:** Publish and **Save as a draft** show their progress. On a phone they stay in the form's flow, not pinned over the keyboard.
- **Targets:** the whole label is a 44 px target, with 1.5 rem checkboxes and radios.
- **Accessibility:** quiz options are grouped and named "Option k of question n", and Remove names its question.
- **Language:** all new text is in English and Hindi.

## Acceptance checks (`e2e/announcement-pages.spec.js`, "P132")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Menu entry; untouched Cancel | PM `p132-pm` | on | Heading; Cancel leaves without a dialog | Pass |
| Negative validation at all three sizes | PM | on | Summary focused with 5 entries in form order; the Text link focuses `#f-body`; the server has 0 announcements; no overflow, 44 px targets, zero axe violations | Pass |
| Past publish time; expiry before publish | PM | on | One summary entry each; values kept | Pass |
| Limited connectivity | PM | on | "No connection: nothing was sent"; values kept | Pass |
| Duplicate action after a lost answer | PM | on | The publish reaches the server but its answer is lost; pressing again gives exactly one announcement, SCHEDULED | Pass |
| India-time boundary | PM | on | 09:00 IST is stored as `03:30Z`; 18:00 IST as `12:30Z` | Pass |
| Unsaved changes | PM | on | Cancel after typing asks once and stays | Pass |
| Phone actions | PM | on | `.na-actions` isn't `position: fixed` | Pass |
| Restricted role | SE | on | Permission screen, no menu entry; the server answers 403 | Pass |

The existing `e2e/comcenter.spec.js` quiz announcement passes unchanged.

## For the module owner

- **Time zone on the server:** `dueText` accepts a date and time with no zone and reads it in the server's zone. The page now always sends `+05:30`, but other API clients can still send a time without a zone. Consider requiring a zone, or reading such times as IST.
- **Saved drafts:** there are no server drafts (`useDraft`) for this form. A half-written announcement is lost if the tab closes; it is kept only by **Save as a draft**.

No role access or business effect was added. Visual approval is pending a page-owner review.
