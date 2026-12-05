# P120 Project Activity Feed

The registered route is `/projects/activity`, with the deep link `?project=<id>&kind=<kind>&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>&q=<text>&page=<n>`. It requires `col.activity.view`, and the company flag is `ff.eng.p0414`. The template roles holding the permission are SYSADM, DIR, CFO, ACCMGR, PROCMGR, COMMGR, PD, PM and AUD.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The baseline and updated captures show three synthetic sample documents on one project, each with a comment. Baseline commit `f18f8eb4`. Implementation commit `7c16eb5c`.

## Route behavior

In the baseline, From and To were sent as bare dates, and the server read them as UTC days. An entry made at 00:30 IST on 5 December was therefore filed under 4 December. **Show more** grew the request limit by 50 at a time. Once the limit passed the server's maximum of 200, the request failed and the rest of the feed could not be reached. Filters lived only in memory, so a reload or a shared link lost them. Every keystroke in Search sent a request. If the chosen project was refused, the whole page became a permission screen and the project chooser disappeared. The kind chips measured 32 px.

In the updated page, each date is sent as the first or last instant of that IST day. A From date later than To is flagged, and nothing is requested. The feed pages by offset with **Newer** and **Older**, 50 entries a page, beyond 200. Focus moves to the results heading. Project, kind, dates, search and page live in the address, and a page past the end moves to the last one. Search waits 300 ms after typing stops. The page states its scope ("Only records of this project that you may open… India time (IST)"). It totals the entries, summarises the kind and dates, and offers **Clear filters**. The project list is read separately, so a refused project keeps the chooser. All targets measure at least 44 px.

The shared `EventList` gained an opt-in `paged` prop. The record Timeline tab doesn't use it and is unchanged. The server query, scope rules and data shape are unchanged. The route has no export, print or PDF.

## Acceptance checks

- **Maker (PM `p120-pm`).** Opened the page from the role menu, chose project P120A and saw the address change to `?project=<id>`. The entry total equals the server's `/col/feed` total, and the list holds that many rows. The depot project's comment and document do not appear.
- **Date boundaries.** One comment was placed at 23:30 IST on 4 December and another at 00:30 IST on 5 December. Filtering From and To to 5 December showed only the 00:30 comment, and filtering to 4 December showed only the 23:30 comment. From after To showed the range error. Clear filters restored the full total.
- **Search and empty results.** `culvert` lands in the address, and its total equals the server's. A search with no match shows the empty state.
- **Past 200 entries.** After 210 more comments, page 5 shows "Entries 201 to 250 of <total>" with the server's rows for offset 200. A reload and Back from Home both kept page 5. A shared link to `kind=comment&page=40` moved to the last comments page with the Comments chip pressed.
- **Approver and auditor.** PD sees the same total as the server reports for PD. AUD holds `col.activity.view` but may not open sample documents, so the server and the page both report 0. Neither shows anything across scope.
- **Unrelated requester (EMP).** Received the permission screen and had no menu entry. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons, inputs, selects and the record links measure at least 44 × 44 CSS pixels, and the scoped WCAG 2/2.1 A and AA axe scan found zero violations.

The existing `e2e/collab.spec.js` project-feed and timeline scenario still passes on desktop and phone.

## Not exercised

Draft, submit, approval, delegation and escalation are not actions of this report. Its approval and workflow entries come from the engine. Import and export row validation is not reachable here.

## For the module owner

No export exists. A CSV of the filtered feed would be a new capability and needs its own acceptance plan.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. The full unit suite ran 2068 tests: 2049 passed, 17 were skipped and 2 failed. One failure was this change's own: two `600px` breakpoints broke the design-literal ratchet. They are now `37.5rem`, and that test passes. The other, `tests/tst-catalogue.test.js` ("most name the requirements they prove"), fails identically at the baseline commit and is unrelated. The six new Chromium scenarios in `e2e/eng-activity-samples.spec.js` and `e2e/messaging-pages.spec.js` passed. Each covers all three viewports itself, so its mobile-project repeat is skipped.

The brief, the part 04.14 records and the Report floorplan supplied the reference. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual approval is pending a page-owner review.
