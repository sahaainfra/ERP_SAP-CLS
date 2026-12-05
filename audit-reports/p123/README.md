# P123 Call

The registered route is `/collab/call`, with the deep link `?call=<id>`. The company flag is `ff.msg.p0502`. The registry declares no route permission. On checking, the server lets only the caller and the invited members of the conversation join. Others are refused. No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The captures show the caller alone in a voice call, waiting for the other member. Baseline commit `f18f8eb4`. Implementation commit `d1b755a6`.

## Route behavior

In the baseline, the page without `?call=` had no heading. Any failure to join produced the same generic error, with a **Retry** that reloaded the whole window. That covered a call that was over, a person who was not invited and a dropped connection alike. The clock ran from page load, not from joining, and nothing said when the connection was lost.

In the updated page, every state carries the "Call" heading. A call that is over (or missed or declined) shows the server's reason and leads back to its conversation. A person who is not part of the call is told so, with no retry. Another failure retries the join without a reload. The clock starts on joining, and an offline notice appears while the connection is lost. Signalling, media, mute, camera, screen sharing and hang-up are unchanged, and calls are never recorded.

## Acceptance checks

- **No call.** `/collab/call` has the heading and "No call".
- **First member (PD).** Opened the call started through the API, with a synthetic microphone. The page shows "Voice call", "Waiting for the others" and "this call is not recorded".
- **Second member (PM).** Joined, and each page showed the other's tile ("Meera Manager" on the caller's). Mute is a pressed toggle. Offline, PM's page showed the notice, which cleared on reconnection.
- **Non-member (EMP).** Received "You are not part of this call" (`data-reason="outside"`) with no retry.
- **Hang-up and ended call.** Hang-up returns the caller to the conversation, PM sees "The call is over", and the server records ENDED. Reopening the link shows "This call is over." (`data-reason="ended"`), and Open Messages returns to the conversation. Switching off the company flag gated the route.
- **Accessibility.** At all three sizes there was no overflow. Call controls measure at least 44 × 44 CSS pixels, and the axe scan found zero violations.

## Not exercised

The route has no totals, export, print or PDF. External-provider meetings open at the provider's address and weren't exercised. Video and screen sharing need a real camera or screen.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 05.02 records and the Report floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
