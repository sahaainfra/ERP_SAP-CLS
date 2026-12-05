# P130 Instruction Register

The registered route is `/collab/instructions`. It requires `msg.instruction.send`, and the flag is `ff.msg.p0504`. The floorplan is List report, and the tracked UI evidence is "Exception".

Who holds the permissions:
- **`msg.instruction.send`:** PM, PD, DIR, HRMGR, CFO, PROCMGR, COMMGR, ACCMGR and PCMGR.
- **`msg.comm.view_all`:** PD, DIR, SYSADM and AUD. It unlocks **All instructions**.

SYSADM and AUD hold `msg.comm.view_all` but not `msg.instruction.send`, so they get the permission screen on the default "Sent by me" view. That limit is recorded below, unchanged.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `a09f252a`. The implementation commit is the one that adds this file. The after captures use 30 synthetic instructions with rotating priorities.

## Hooks and services traced

- `useQuery(['comm','register', params])` calls `comm.instructions` → `GET /msg/instructions`.
  - **Query parameters (`parseInstrList`):** `view`, `status`, `priority`, `overdue`, `q`, `from`, `to`, `limit` and `offset`.
  - **What the server returns:** one page of rows, the filtered `total`, and a `summary` over the whole filtered register.
  - **Dates:** the server reads `from` and `to` as India calendar days.
- **Detail:** `GET /msg/instructions/:id`.
- **Cancel:** `POST /msg/instructions/:id/cancel`. Only the sender may cancel, or a holder of `msg.comm.view_all`.
- **Export:** `GET /msg/instructions/export` with the same filters. It returns a CSV of up to 2000 rows.

## Route behavior

**Baseline:**
- The filters lived only in memory, so a reload, a link or Back lost them.
- The server returned 50 rows a page and a total, but the page showed only the first 50, with no paging and no count.
- The search sent one request per keystroke.
- **Export** saved whatever came back.
- Any refresh error replaced the page.
- The detail panel had no history step, and **Cancel** used the browser's prompt.
- The KPI tiles were divs with no relation to the filters.
- The date range could be reversed, and its dates had no time zone.
- The empty state didn't separate "filtered out" from "no instructions".

**Updated:**
- View, status, priority, overdue, search, From and To, page and the open instruction (`open=`) all live in the address. Opening an instruction adds a history step, so Back closes it on the same page.
- The server pages 25 at a time with `limit` and `offset`, with **Newer** and **Older** buttons. A status line reads "Showing 26–30 of 30 instructions, newest first".
- The totals are a description list under the heading "Totals for these filters". They are the server's summary for the whole filtered register.
- The search waits until typing stops.
- The From and To fields are labelled as sent date in IST. A reversed range is refused, sends nothing and disables the export.
- **Export** names its row count, sends the same filters, and offers a retry when it fails.
- A failed refresh, including one with no connection, keeps the list and says why.
- **Cancel** asks for the reason on the page, checks it before sending, shows its progress and confirms the result.
- A filtered list with no match offers **Clear filters**.
- On a phone the rows show as labelled cards and the filters stack full width.

## Acceptance checks (`e2e/comcenter-pages.spec.js`, "P130")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu at all three sizes | PM `p130-pm` | on | 25 rows, "Showing 1–25 of 30", totals and "Export CSV (30 rows)" equal the server's; no overflow, 44 px targets, zero axe violations | Pass |
| Page bounds | PM | on | Older gives `page=2` with 5 rows starting at the server's offset 25; a reload keeps it | Pass |
| Open a record, then Back | PM | on | `open=<id>`, heading focused, 2 recipients; Back returns to page 2 with the panel closed | Pass |
| Filters equal to the server | PM | on | `?priority=HIGH`; row count, totals and export count equal the server's filtered total | Pass |
| Export failure, retry and scope | PM | on | 503 message and retry; the request carries `view=sent&priority=HIGH`; the CSV ids equal the server's filtered rows | Pass |
| India-time date boundaries | PM | on | From = To = today (IST) keeps them all, as on the server; From after To is refused and disables export; tomorrow gives the filtered empty state, and Clear filters restores the list | Pass |
| Limited connectivity | PM | on | "No connection…" on a changed filter; it catches up when the connection is back | Pass |
| Cancel | PM | on | A short reason is refused before sending; a valid one gives the notice, the "Cancelled: …" detail and server status CANCELLED | Pass |
| Second member with send and view-all | PD `p130-pd` | on | Their own register is empty; **All instructions** puts `view=all` in the address and shows 30 | Pass |
| No permission | SE | on | Permission screen, no menu entry | Pass |
| Flag off | PM | off | The route is gated and the menu entry is removed | Pass |

The existing `e2e/comcenter.spec.js`, which covers the register's 50% row, recipients and export, passes on desktop and phone.

## For the module owner

- **SYSADM and AUD:** they hold `msg.comm.view_all` without `msg.instruction.send`. The server refuses them the default "Sent by me" view, so the route shows them the permission screen and they can't reach **All instructions**. Letting them open the page straight on the All view would change role access, so it needs a decision and its own acceptance plan.
- **Sort:** the sort is fixed to newest first on the server.
- **Due dates:** the date-only due time described in `audit-reports/p128` applies here too.

No role access or business effect was added. Visual approval is pending a page-owner review.
