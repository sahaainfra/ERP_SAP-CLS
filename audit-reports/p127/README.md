# P127 Open-Source Licence Register

The registered route is `/admin/licences`. It requires `sec.licence.view`, and the company flag is `ff.msg.p0503`. The floorplan is List report, and the tracked UI evidence is "Exception". View is held by SYSADM, ITADM, DIR and AUD. Only SYSADM holds `sec.licence.edit`. EMP holds none.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `4eb0d3d3`. The implementation commit is the one that adds this file. The baseline register holds only the 4 seeded rows. The updated captures follow a project scan, with 45 rows.

## Hooks and services traced

- `useQuery(['sec','licences',filters])` → `secApi.licences` → `GET /sec/licences?q&status&licence`. This route uses the strict `parseRegisterQuery` and `gov.register.list`. The server filters and orders by component. Its counts are per status for the whole register.
- Export → `GET /sec/licences/export` with the same filters. It is the same `register.list`, audited, as CSV with a guard against formula injection.
- Add or edit → `POST /sec/licences` (`parseRegisterEntry`, idempotent upsert keyed by component). Here the status never changes.
- Scan → `POST /sec/licences/scan`.
- Review → `POST /sec/licences/reviews` (`idempotentRequired`, 409 while one is PENDING).

## Route behavior

**Baseline:**
- The filters lived only in memory, so a reload, a link or Back lost them.
- The search sent one request per keystroke.
- Every row rendered at once.
- **Export** saved whatever came back, including an error body.
- The licence-kind select had no test id.
- The Edit buttons were all named "Edit".
- The edit form opened inline with no history step, and the save checks covered only presence.
- Save, scan and review had no busy state.
- The empty state didn't separate "filtered out" from "empty".

**Updated:**
- Search, status, licence kind, page and the open component (`edit=`) live in the address. A reload, a shared link or Back restores them.
- The search waits until typing stops.
- The page shows the server's filtered rows 25 at a time with Previous and Next. A line reads "Showing 1–25 of N matching components (M in the register)", and focus moves to the results heading.
- **Export** names its scope ("Export CSV (N rows)"), sends the same filters and checks the answer. A failure shows the reason and **Try the export again**.
- A filtered list with no match says so and offers **Clear filters**.
- Offline, a changed filter says the list predates the change, and the list catches up when the connection returns.
- Opening a component adds a history step, so Back closes it and returns to the same filtered page.
- The form validates the server's limits with an error summary.
- Save, scan and review show their progress.
- Save and review keep one idempotency key per body, so a press after a lost answer is answered once.
- The component name is read-only when editing (the server keys by it).
- Read-only holders are told why.
- On a phone the rows stay as labelled cards, and the filters stack full width.

## Acceptance checks (`e2e/messaging-pages.spec.js`, "P127")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu, three sizes | SYSADM `p127-sys` | on | 25 rows, totals equal to the server's, no overflow, 44 px targets, zero axe violations | Pass |
| Filters equal to the server | SYSADM | on | `?status=TO_REVIEW&licence=permissive`, totals and the "Export CSV (N rows)" count equal the server's list | Pass |
| Pagination and deep link | SYSADM | on | Next gives `page=2` with the server's 26th row first; a reload keeps it | Pass |
| Open a record, then Back | SYSADM | on | `edit=<id>` opens that component; Back returns to page 2 of the filtered list with the form closed | Pass |
| Export failure, then retry, export scope | SYSADM | on | 503 message and retry; the request carries the same filters, and the CSV components equal the server's filtered rows | Pass |
| No data (filtered) | SYSADM | on | "No component matches these filters.", and Clear filters restores the full list | Pass |
| Limited connectivity | SYSADM | on | "No connection" on a changed filter; the server's copyleft rows show once the connection is back | Pass |
| Negative validation, then duplicate save after a lost answer | SYSADM | on | Three summary links, focus, 0 requests; then one component created from two requests | Pass |
| Two read-only members | ITADM, DIR | on | Read-only note, no Add or Edit, Export enabled | Pass |
| Non-member | EMP | on | Permission screen, no menu entry | Pass |
| Flag off | SYSADM | off | Gated route, no menu entry | Pass |

In `e2e/secure-messaging.spec.js` (AC-01), the scan now takes the register past one page, and `libsignal` falls on page 2. The scenario now searches for `libsignal` before checking its approved status. It passes on desktop and phone.

## For the module owner (new capability)

`GET /sec/licences` returns the whole filtered register, and the page shows it 25 at a time. That is enough for a project's dependency list. A server-side `limit` and `offset` with a filtered `total` would be needed if the register grew to thousands of rows. Sort is fixed to the component name on the server. No new role access and no new business effect were added.

The brief, the part 05.03 records and the List report floorplan supplied the reference. Visual approval is pending a page-owner review.
