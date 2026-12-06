# P128 Communication Center

The registered route is `/collab/center`, with flag `ff.msg.p0504` and the Report floorplan. The route declares no permission, which is intended. Each person's Center comes from `GET /msg/center/summary`, and the server builds it from that person's own conversations, acknowledgements and escalations. So any signed-in person may open it and sees only their own figures.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `a09f252a`. The implementation commit is the one that adds this file. Fixture: one group conversation (PM and two site engineers), one HIGH and one NORMAL instruction, and one escalation raised by the engineer.

## Hooks and services traced

- `useCenter` reads `['comm','summary']` from `comm.summary` (`GET /msg/center/summary`). It refreshes every 30 seconds, and live events on `user:<name>` also trigger a refresh.
- The tiles come from `summary(actor)`: conversation counts by type, pending acknowledgement counts, sent instructions, unread announcements and escalations.
- The pending list shows the person's first 5 pending acknowledgements. **Acknowledge** calls `comm.ack` (`POST /msg/instructions/:id/ack`, idempotent; it returns a replay if already acknowledged).
- The **Escalations** section reads `comm.escalations('mine' | 'received')`. **Resolve** calls `POST /msg/escalations/:id/resolve`.
- Every tile links to the matching view of Messages: `view=TEAM`, `PROJECT`, `SITE`, `DEPARTMENT`, `RECORD`, `unread`, `important` or `escalated`. Each of these views exists in the Messages page.

## Route behavior

**Baseline:**
- A refresh that failed (every 30 seconds, or any refresh while offline) replaced the whole page with an error screen.
- The page gave no scope or time for its figures.
- **Acknowledge** had no progress state and no confirmation.
- **Resolve** used the browser's prompt.

**Updated:**
- A scope and time line reads "Your conversations and instructions only. Figures as of <date time> (India time)".
- A **Refresh** button shows progress.
- A failed refresh keeps the last figures and says why, including when there is no connection.
- **Acknowledge** shows progress and names the instruction for screen readers. Its result is announced and focused, and a failure says so.
- **Resolve** asks how the escalation was resolved on the page, checks for at least 3 characters before sending, and shows its progress.

The tiles, labels, links and data are unchanged.

## Acceptance checks (`e2e/comcenter-pages.spec.js`, "P128")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu at all three sizes | SE `p128-se` | on | The tiles equal the server summary (2 pending, 1 important, chats); the time line is shown; no overflow, 44 px targets, zero axe violations | Pass |
| Limited connectivity | SE | on | Refresh shows "No connection: the figures are from…" and the tiles stay; Acknowledge says it could not be sent | Pass |
| Acknowledge once the connection is back | SE | on | The notice is focused, the tile drops to 1, and the server agrees | Pass |
| Resolve an escalation | SE | on | A too-short answer is refused before sending; a valid one empties the list, and the server shows RESOLVED | Pass |
| Second member | SE `p128-se2` | on | Their own 2 pending acknowledgements | Pass |
| Person outside the conversation | EMP | on | A menu entry, 0 pending, none of the conversation's text | Pass |
| Flag off | SE | off | The route is gated and the menu entry is removed | Pass |

The existing `e2e/comcenter.spec.js` passes on desktop and phone.

## For the module owner

A due date given without a time is stored as `12:29:59Z`, which is 17:59 India time, by `dueIso` in `src/server/modules/msg/comcenter.js`. The comment there says "the end of that day in India", which would be `18:29:59Z`. The pages show the stored time faithfully. Correcting it moves escalation times, which is a business effect, so it needs its own change and acceptance plan.

No role access, business effect or data contract was added. Visual approval is pending a page-owner review.
