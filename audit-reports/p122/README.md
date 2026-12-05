# P122 Messages

The registered route is `/collab/messages`, with the deep link `?c=<conversation>&m=<message>&view=<view>`. The company flag is `ff.msg.p0501`. The registry declares no route permission. On checking, the server lists only conversations the person is a member of. It adds gateway threads only for holders of `comm.log.view` and refuses messages from any other conversation. No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Both captures show two synthetic direct conversations, one with two unread messages. Baseline commit `f18f8eb4`. Implementation commit `d1b755a6`.

## Route behavior

In the baseline, the view was read from `?view=` on load but never written. Choosing Unread and then reloading, or opening a conversation, fell back to All. The list gave no total, and nothing said when only the server's 100 most recent conversations were shown. The filter chips measured 32 px.

In the updated page, the view is written with the conversation (`?c=<id>&view=unread`), and Back restores it. Above the list, a status line reports "<n> conversations you are in, <m> with unread messages" from the server's own counts. It adds a note when only the most recent are listed. List controls and the header action measure at least 44 px. The conversation list, thread, composer, details pane and pop-out window keep their look and behavior. Message sending and retry still go through the existing outbox, whose resend replays its idempotency key.

## Acceptance checks

- **First member (PD `p122-pd`).** Opened the page from the role menu. The status line reads "2 conversations you are in, 1 with unread messages", matching the server's `counts`. The unread badge reads 2 and is labelled "2 unread".
- **View and unread.** Unread writes `?view=unread`, and a reload keeps the chip pressed with only the unread conversation. Opening it writes `?c=<id>&view=unread`. The server's unread count drops to 0, the line updates, and Back returns to `?view=unread`.
- **Second member (PM).** Sees "1 conversations you are in, 0 with unread messages".
- **Non-member (EMP).** Sees "0 conversations…", and the words of the conversation appear nowhere even with `?c=<id>`. The API refuses its messages. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. List and header targets measure at least 44 × 44 CSS pixels, and the axe scan of the whole Messages app found zero violations.

`e2e/messages.spec.js`, `e2e/messaging-features.spec.js` and `e2e/secure-messaging.spec.js` still pass on desktop. The first two also pass on phone. They cover the three-pane layout, unread counts in real time, file attachments and their scope, search and receipts.

## Not exercised

The route has no export, print or PDF. Legal holds are placed on Messaging Settings (P124). Date filters live in the existing Search filters and are unchanged.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 05.01 records and the Report floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
