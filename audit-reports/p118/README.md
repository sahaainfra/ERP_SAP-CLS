# P118 Conflict Resolution

The registered route is `/field/sync/conflicts`, and the company flag is `ff.eng.p0415`. The registry declares no route permission. On checking, the server lists and resolves only the signed-in person's own conflicts (`GET /off/commands?status=CONFLICT`, `POST /off/commands/:id/resolve`, both own-scope). No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The baseline shows one conflict made through the sync API, as a second phone would. The updated captures show two. Baseline commit `dd2cf6e6`. Implementation commit `021e841d`.

## Route behavior

In the baseline, a command sent without its own label was titled by its code (`sample_doc`), and an empty value would have shown as `null`. The page had no totals and no scope or time-zone statement. "Use my choices" was disabled with no explanation. A decided card simply vanished without confirming anything. If a resolve answer was lost, the retry showed the server's "nothing to resolve" error. Offline, the page showed a generic error, and the buttons stayed enabled.

The updated report states its scope (own changes in this company, IST). Tiles total the conflicts waiting and resolved, using the server's own status counts, and a note appears when more than 50 are waiting. Each card is titled by the form name and shows how many fields have a side. The outcome is announced in a notice that takes focus. A 409 or 404 on resolve is treated as already decided: the local command is settled and the list re-read. Offline, the decision buttons are disabled with a reason. Keep mine, Keep the server's and field-by-field merge, and their request bodies, are unchanged. The route has no export, print or PDF.

## Acceptance checks

- **Maker (SE `p118-maker`).** Opened the page from the role menu. Two synthetic conflicts produced totals of waiting 2 and resolved 0, two cards and the title "Sample document". The merge button stayed disabled at 0 and at 1 of 2 chosen fields. Merging with title from mine and amount from the server gave the totals 1 and 1, a focused notice, and a server record holding exactly those values.
- **Limited connectivity.** Offline, the notice appears and the buttons are disabled. They come back with the connection.
- **Duplicate retry.** The first "Keep the server's" reached the server, and its answer was dropped. Pressing it again reported "already decided", the empty state appeared and the totals read 0 and 2. The server's resolutions are exactly `MERGE` and `SERVER`, and the record keeps the server's title.
- **Approver (PM) and unrelated requester (EMP).** Each sees totals of 0 and no cards, so there is no cross-person reporting. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons, links and the choice labels measure at least 44 × 44 CSS pixels, and the scoped WCAG 2/2.1 A and AA axe scan found zero violations.

The existing AC-01 conflict scenario in `e2e/offline.spec.js` still passes. The styles live in `styles.css`, because this page is kept for offline use (see P116).

## Not exercised

Draft, approval, delegation and escalation don't apply to this route. The module's import/export validation isn't reachable from this page.

The brief, the part 04.15 records and the Report floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
