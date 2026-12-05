# P121 Sample Documents

The registered route is `/engine/sample-docs`, with the deep link `?status=<status>&q=<text>&page=<n>&open=<id>`. It requires `eng.sample.use`, and the company flag is `ff.eng.p0401`. EMP and AUD don't hold the permission.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The baseline shows three synthetic drafts. The updated captures show the same drafts with the new-document form open. Baseline commit `f18f8eb4`. Implementation commit `953ca249`.

## Route behavior

In the baseline, every press of Save, Submit or Amend sent a new idempotency key. Pressing Save again after a lost answer therefore created a second draft. A lost Submit answer left an error, although the document was already in approval. Offline, the action silently waited with the button disabled. The form relied on browser validation, which showed one bubble at a time and offered no summary. Filters and page lived only in memory, and search sent a request on every keystroke. Notices were English-only strings.

In the updated page, the form keeps one key per attempt, and changing any value starts a new attempt. Retrying an unchanged Save therefore gets the server's first answer back. After a lost Submit, the page reads the document again and says it is already in approval, with the link to that approval. Offline, it says it is waiting and sends once when the connection returns. Before anything is sent, the page checks the server's rules (title 3 to 120 characters, rupees with up to 2 decimals). It then shows an error summary that takes focus and links to each field. Typed values stay through every recoverable error. A version conflict offers **Load the latest version** instead of discarding the edit. Status, search, page and the open document live in the address. A filtered empty list has its own state with **Clear filters**. Notices are in the English and Hindi catalogues. Request bodies, status rules and the approval path are unchanged.

## Acceptance checks

- **Maker (SE `p121-maker`).** Opened the page from the role menu. It lists 3 rows, and the count equals the server total.
- **Untouched draft and negative validation.** Save sent no request. The summary named "Title" and "Amount (₹)" and took focus, and its link moved focus to the amount. `ab` / `12.345` kept both values, marked them invalid and sent no request.
- **Duplicate retry.** The first Save reached the server (201), and its answer was dropped. The page said it could not be sent and kept the values. The second Save opened the new document, and the server holds exactly one `Scaffolding for pier 4`.
- **Conflicting version.** The document was changed through the API during an edit. Save reported the change and kept "pier 4 and 5". **Load the latest version** showed the server's title.
- **Limited connectivity.** Offline, Submit showed "Waiting for the connection". On reconnection it went into approval once and opened the matching workflow instance.
- **Lost Submit answer.** A second document's submit reached the server, and its answer was dropped. The page reported "already submitted into approval" with no error. The server counted one submit, and the approval link opened that instance.
- **Address.** Draft + `culvert` + open document survive a reload. A search with no match shows its empty state, and Clear filters restores 4 rows.
- **Approver (PM).** Opens the document in approval with no Edit or Submit. **Unrelated requester (EMP)** received the permission screen and had no menu entry. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Every button, input, select and row link measures at least 44 × 44 CSS pixels, and the scoped axe scan found zero violations.

The module's approve, return, resubmit, question and amend paths through this page remain covered by `e2e/workflow.spec.js`, which passes unchanged on desktop and phone.

## Not exercised

Delegation and escalation belong to the workflow engine pages. Import and export of sample documents run through the Import Center (P113/P114), not this page.

## For the module owner

The server accepts a project on create, but this form never offered one. Adding a project chooser would be a new capability and needs its own plan.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 04.01 records and the Form floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.
