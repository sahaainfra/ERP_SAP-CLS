# P119 Devices

The registered route is `/admin/devices`, with the deep link `?status=ACTIVE|REVOKED&q=<text>&page=<n>`. It requires `off.device.manage`, and the company flag is `ff.eng.p0415`. The template roles holding the permission are SYSADM and ITADM. AUD holds only `off.sync.view_all` and is denied.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Each browser that opens the application registers its own device. The captures therefore include the viewer's "Computer" rows. Baseline commit `dd2cf6e6`. Implementation commit `b67e1108`.

## Route behavior

In the baseline, **Export CSV** wrote only the 25 rows on screen, whatever the filters matched. Filters and page lived only in memory, so a reload, a link or Back lost them. Every keystroke sent a request. A filter with no match said "No device" with set-up advice. Last sync showed only a relative time. Revoking a device that someone else had just revoked left the dialog open with a conflict error.

In the updated list, the export pages through the whole filtered set (100 per request) with the same seven columns and the same audit log call, now with the true row count. It shows progress and a retryable error. Status, search and page live in the address, and a page past the end moves to the last one. Search waits 300 ms after typing stops. Active filters are summarised with **Clear filters**, and a filtered empty list has its own state with that action. Last sync adds the absolute IST time. A revoke that meets a device already revoked closes the dialog and refreshes the row. On a phone, each row is a labelled card, including the actions cell. The server's scope, sort, page size and revoke rule are unchanged.

## Acceptance checks

- **Maker (ITADM `p119-it`).** Opened the page from the role menu. Thirty synthetic devices, two of them revoked, plus the viewer's own browser give "29 active, 2 revoked" and 25 rows. The pager count equals the server total.
- **Pages and navigation.** Next showed page 2 at `?page=2`, with the server total minus 25 rows. Both a reload and Back from Home kept page 2.
- **Export.** An interrupted export showed the error. The retry downloaded `devices.csv` with the header and one line for every device on the server, not just the 25 on screen. With the Revoked filter, the export held exactly 2 rows.
- **Filters.** Revoked produced `?status=REVOKED`, 2 rows and the summary "2 device(s) match Revoked." Search `p119-qa` produced `?q=p119-qa` and the same 3 rows as the server. A search with no match showed the empty state, and Clear filters restored the list.
- **Second administrator (SYSADM).** Revoked a device while the ITADM dialog was open. Submitting reported "already revoked", and the row shows Revoked. An ordinary revoke shows the notice and removes the button. The server counts 4 revoked.
- **Denied.** AUD and EMP each received the permission screen and had no menu entry. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons, selects and inputs measure at least 44 × 44 CSS pixels, and the scoped WCAG 2/2.1 A and AA axe scan found zero violations.

## For the module owner

- The server offers no Wiped filter (revoked includes wiped) and no column sort. Adding either is a new capability that needs its own acceptance plan.

The brief, the part 04.15 records and the List report floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.

## Verification (P118 and P119)

These checks ran on Node 24 with Chromium. The production build, TypeScript and changed-file ESLint passed. The `documents`, `eng-pack37`, `offline` and `offline-scope` unit and API tests passed 25 of 25.

Across `offline`, `offline-pack66`, `documents` and `engg`, 20 cases passed and 4 mobile repeats were skipped. One case failed on both projects: `engg.spec.js` AC-01, which waits for `cmp-file-right` on the drawing comparison page. It passes alone and passed twice more when `documents.spec.js` and `engg.spec.js` ran together. That makes it intermittent, and it is not part of these routes.
