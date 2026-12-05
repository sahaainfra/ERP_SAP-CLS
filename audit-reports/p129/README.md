# P129 Pending Acknowledgements

The registered route is `/collab/acknowledgements`, with flag `ff.msg.p0504` and the Report floorplan. The route declares no permission, which is intended. `GET /msg/acknowledgements/pending` returns only the instructions addressed to the person asking. So any signed-in person may open the page and sees only their own worklist.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `a09f252a`. The implementation commit is the one that adds this file. Fixture for the checks: one URGENT instruction, one NORMAL instruction placed past its due time, and one LOW instruction, sent to two site engineers.

## Hooks and services traced

- `usePending` reads `['comm','pending']` from `comm.pending`. It refreshes every 30 seconds and also on live events.
- The server orders the list overdue first, then by priority, then by due time.
- The counts are pending, overdue and urgent.
- **Acknowledge** calls `comm.ack(id, response)`. **Acknowledge the selected** calls `comm.bulkAck(ids)` (`POST /msg/acknowledgements/bulk`). That call refuses HIGH and URGENT instructions with a 422, because those are acknowledged one by one.

## Route behavior

**Baseline:**
- A failed refresh replaced the worklist with an error screen.
- The totals appeared only as one sentence in the subtitle, and the page gave no time.
- Selecting needed one click per row.
- Actions had no progress state, and two presses could both be sent.
- A failure gave no recovery hint.
- The Answer field's label didn't name its instruction, so every row had the same label.
- The checkboxes were small.

**Updated:**
- Accessible totals show Waiting, Overdue and Urgent. The time line reads "As of <date time> (India time)".
- A failed refresh keeps the list, says why, and offers **Try again**.
- **Select the N that can be acknowledged together** picks every row that is not HIGH or URGENT. HIGH and URGENT rows say "One by one".
- Every action shows its progress and blocks a second press. Results are announced and focused.
- With no connection, the page says it could not be sent and keeps the typed answer.
- Each row's Answer field and Acknowledge button name the instruction.
- The checkboxes sit on 44 px rows.

The server's order and the bulk rule are unchanged.

## Acceptance checks (`e2e/comcenter-pages.spec.js`, "P129")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu at all three sizes | SE `p129-se` | on | Totals 3/1/1 equal the server's; the server's order with the overdue row first, its due "10-Jan-2026 23:59 · overdue"; no overflow, 44 px targets, zero axe violations | Pass |
| Bulk with an URGENT row picked | SE | on | Bulk is disabled, with the "one by one" note | Pass |
| Bulk with the two allowed rows | SE | on | "2 acknowledged.", focused; 1 row left; the total is 1 | Pass |
| Limited connectivity | SE | on | "could not be sent…", answer kept; once back, it is acknowledged and the server holds the answer | Pass |
| No data | SE | on | "Nothing to acknowledge" | Pass |
| Second member | SE `p129-se2` | on | Their own 3 rows | Pass |
| Person outside the conversation | EMP | on | A menu entry, "Nothing to acknowledge", total 0 | Pass |
| Flag off | SE | off | The route is gated and the menu entry is removed | Pass |

The existing `e2e/comcenter.spec.js` passes on desktop and phone.

## For the module owner

The date-only due time described in `audit-reports/p128` (17:59 IST rather than the end of the day) applies here too. There is no export on this route, and none was added. No role access or business effect was added. Visual approval is pending a page-owner review.
