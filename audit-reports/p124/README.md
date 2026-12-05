# P124 Messaging Settings

The registered route is `/admin/messaging`. It requires `msg.settings.view`, and the company flag is `ff.msg.p0502`. The template roles are SYSADM (view and `msg.settings.edit`), ITADM (view) and AUD (view and `msg.legal_hold.manage`). DIR also holds `msg.legal_hold.manage`, but without view.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `f18f8eb4`. Implementation commit `d1b755a6`.

## Route behavior

In the baseline, the form had `noValidate` and no checks of its own. Out-of-range values went to the server, and its messages appeared field by field with no summary. Send stayed enabled while a request was running. After a lost answer, a second press met the server's "already waiting" conflict as a bare error. **Export** saved whatever the server returned: on a failure, the error body was downloaded as `messaging-settings.json`. A read-only holder saw disabled fields with no reason. A legal hold accepted any conversation text.

In the updated page, every limit is checked before sending (the server's ranges, an https provider address, a date not in the past and a reason of at least 5 characters). An error summary takes focus and links to each field, and values stay. Send is disabled while it runs. On a 409, the page reloads the settings, shows the change already waiting and keeps the typed values. Export checks the answer: a failure shows the reason and **Try the export again**, and the file is still the server's audited export. A holder without `msg.settings.edit` is told why. A hold needs a numeric conversation. The request body, approval rule and history are unchanged.

## Acceptance checks

- **Maker (SYSADM `p124-sys`).** Opened the page from the role menu.
- **Negative validation.** A 5000-minute edit window and an empty reason sent no request. The summary listed both and took focus, its link moved focus to the reason, and 5000 stayed.
- **Duplicate action.** The first valid send reached the server, and its answer was dropped. The page said it could not be sent and kept the reason. The second press showed the pending version with the server's "already waiting for approval" message. The server holds exactly one PENDING version, and two requests were made.
- **Export recovery.** A 503 showed "The export is not available right now." and **Try the export again**. The retry downloaded `messaging-settings.json` holding `config` and `exportedAt`.
- **Second member, read-only (ITADM).** Sees the read-only note, no Send, and a working Export.
- **Legal hold (AUD).** `abc` is refused as digits-only. The conversation number places a hold listed as "Under hold".
- **Unrelated requester (EMP).** Received the permission screen and had no menu entry. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Every control measures at least 44 × 44 CSS pixels (checkboxes have 44 px rows), and the axe scan found zero violations.

The existing AC-05 scenario in `e2e/messaging-features.spec.js` passes on desktop and phone. The unit test for approval by a second person, audit and secrets still passes.

## Not exercised

Approval of the pending version happens on the workflow pages. Releasing a hold still uses the browser's prompt; that release must come from another person and is covered by the FR-09 unit test.

## For the module owner

Replacing the release prompt with an in-page dialog is a separate accessibility improvement and needs its own plan.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 05.02 records and the Form floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
