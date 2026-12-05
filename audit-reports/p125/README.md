# P125 Safety Number Verification

The registered route is `/collab/safety-number`, with the deep links `?c=<secure conversation>` and `?u=<username>`. The company flag is `ff.msg.p0503`. The registry declares no route permission. On checking, conversation details are served only to members. A person's own devices are their own, and verification trust is stored in the browser's device store. No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Both captures show the member's devices. The updated captures add the 60-digit number with the second member. Baseline commit `f18f8eb4`. Implementation commit `d1b755a6`.

## Route behavior

In the baseline, **Mark as verified** had no busy state, no confirmation and no error handling: a failure became an unhandled rejection. Offline, it waited on a network re-read that never finished. A non-member opening `?c=` got a generic error with a retry. `?u=` with the person's own name compared them with themselves.

In the updated page, marking writes the trust to the device store and confirms at once ("Marked as verified on this device."). The number is then read again in the background, and a failure is reported. The button is disabled while busy. A non-member is told safety numbers are shown only to members. The page refuses to compare a person with themselves. The digits, comparison and device list are unchanged.

## Acceptance checks

- **Set-up.** The licence review and the secure-messaging policy were approved as in `e2e/secure-messaging.spec.js`. Each member set up a device from this page.
- **First member (PD).** Opened the page from the role menu. `?u=<PM>` shows 60 digits identical to PM's `?u=<PD>`. All ones read "does not match", the first 30 digits read "Keep typing", and the right digits read "It matches."
- **Limited connectivity.** Offline, Mark as verified confirmed at once with no error. Back online, "you verified this number" shows and the button is disabled. A reload keeps it.
- **Self.** `?u=<PD>` shows the self message and no digits.
- **Non-member (EMP).** `?c=<conversation>` shows "You are not in this conversation" and no digits. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons and inputs measure at least 44 × 44 CSS pixels, and the axe scan found zero violations.

The key-change warning, accepting new keys and two devices remain covered by `e2e/secure-messaging.spec.js`, which passes.

## Not exercised

The route has no export, print or PDF. Revoking a device still uses the browser's prompt (see P124 for the module owner).

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 05.03 records and the Form floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
