# P081 My Submissions & Watch List

A signed-in user can open `/approvals/submissions` from My Work when the company enables `ff.eng.p0403`. The registry lists no extra permission and the navigation entry uses `self`. “I submitted” lists the user's active workflow submissions. “I follow” lists the instances that user watches. Being assigned an approval alone does not place it on either list.

Baseline `2d4d3e9b` includes P080. Implementation `233b176a`. The W02 handover, 04.03 discovery and W03 list floorplan supplied the design context. The standalone prompt contract, module contract and execution guide were unavailable in the workspace.

## Route contract

The page calls `GET /workflow/inbox/submissions` with the selected list, workflow status, search words, offset and limit. The service uses the current company and user, selects up to the existing 1,000 most recent candidate instances, filters by status and case-insensitive document reference, title or type label, and returns a total and up to 25 rows. Each row links to its workflow instance and shows the document reference, amount, workflow status, current assignees and submission time.

Stop following posts to the existing instance unwatch action. Removing a watch leaves the underlying submission and its approval history intact. The service owns ordering. This route has no configurable sort, multi-selection, saved variants, export, print, import or approval decision action.

## Acceptance results

| Scenario | Observed result |
| --- | --- |
| Filter and return | A PD maker submitted 27 documents. Filtering the watch list to running cable documents produced 26 results on pages of 25 and one. Back from the workflow instance restored the selected tab, both filters, page two and the same document. |
| Stop following | Two immediate clicks produced one request. A simulated 503 retained the row and displayed an error. Retry removed the watch, returned the filtered list to page one of one and left the maker's 26 matching submissions available. |
| Empty and failed reads | A failed list request displayed Retry and recovered in place. A search with no matches offered Clear filters. The unfiltered empty states distinguished submissions from watches. |
| Permission and navigation | The maker reached the page through My Work. The assigned PM and an unrelated SK requester each saw their own empty lists. Switching company cleared the maker's rows. With the feature disabled, the menu omitted the entry and the direct URL displayed the disabled state. |
| Responsive controls | The desktop and tablet display inline filters. The phone uses labeled document cards and the same native filter sheet as My Approvals. Escape preserves the search and returns focus to the opener. Arrow keys select and focus the other tab. |

## Browser evidence

Each image shows a submitted pump maintenance request in the maker's PD shell with the flag enabled.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Phone, 360 × 740 | [List](original/mobile.png) | [List](updated/mobile.png) · [Filter sheet](phone-filters.png) |
| Tablet, 768 × 1024 | [List](original/tablet.png) | [List](updated/tablet.png) |
| Desktop, 1280 × 800 | [List](original/desktop.png) | [List](updated/desktop.png) |

Verification passed the production build, TypeScript, changed-file ESLint and 42 service tests. All nine focused Chromium scenarios and accessibility captures passed, including the open phone sheet. The three viewports fit without horizontal overflow and had zero serious or critical axe findings under WCAG 2.0 and 2.1 A/AA. The initial test used an exact label selector for the Status dropdown and timed out. The final test located the combobox by its accessible role and name. The broader document, engineering, inbox, workflow and submissions crawl passed 33 checks with 11 configured skips.

Visual sign-off is pending owner review. No approved P081 device reference was supplied.
