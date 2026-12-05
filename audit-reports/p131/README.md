# P131 Announcements

The registered route is `/collab/announcements`. It declares no permission (each view is checked by the server), and the flag is `ff.msg.p0504`. The floorplan is Report.

Who sees what:
- **For me:** everyone. The server lists only the announcements addressed to the person.
- **Sent by me:** holders of `msg.announcement.send` (PM, PD, DIR, HRMGR, CFO, PROCMGR, COMMGR, ACCMGR and PCMGR).
- **All:** holders of `msg.comm.view_all` (PD, DIR, SYSADM and AUD).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p131-before-1280.png) | [After](p131-after-1280.png) |
| Tablet 768 × 1024 | [Before](p131-before-768.png) | [After](p131-after-768.png) |
| Phone 360 × 740 | [Before](p131-before-360.png) | [After](p131-after-360.png) |

The baseline is `ec0275b4`. The before captures show two published announcements in the sender's view. The after captures show 30 synthetic announcements addressed to an engineer.

## Hooks and services traced

- `useQuery(['comm','announcements', view, status, page])` calls `comm.announcements` → `GET /msg/announcements`.
  - **Query parameters (`parseAnnouncementList`):** `view` (received, sent or all), `status`, `limit` and `offset`.
  - **What the server returns:** one page of rows, the filtered `total`, and `unread` for the received view.
- **Detail:** `GET /msg/announcements/:id`. The first open by a recipient posts `/read`.
- **Confirm:** `POST /msg/announcements/:id/confirm` with the quiz answers.
- **Publish:** `POST /msg/announcements/:id/publish`. **Cancel:** `POST /msg/announcements/:id/cancel`. Only the sender may do either.
- `comm.publishAnnouncement`, `comm.cancelAnnouncement` and `comm.confirmAnnouncement` now accept an idempotency key.

## Baseline findings

- Only the first 50 rows were shown, with no paging and no count. The server's total was ignored.
- The view lived in memory: a reload or a link lost it, and the tabs were not real tabs (`role="tab"` with no tab panel).
- The unread count didn't change after opening an announcement until the page reloaded.
- Any refresh error replaced the list.
- **Cancel** used the browser's prompt, and a reason under 5 characters was silently dropped.
- Publish, cancel and confirm had no progress state, and a fresh key on each press could repeat them.
- Delivery figures were one sentence, and some text was English-only ("expires", "quiz … of …", "% read").
- The view chips (32 px) and the title links (28 px) were below 44 px. There were no axe violations and no overflow.

## Changes

- **Address state:** view (only when it isn't "For me"), status, page and the open announcement (`a=`) live in the address.
  - Opening an announcement adds a history step, so Back closes it on the same page.
  - An address for a view the person may not see falls back to "For me", so other people's announcements never show.
- **Server paging:** 25 a page through `limit` and `offset`, with **Newer** and **Older** buttons and "Page x of y". A page past the end moves to the last page.
- **Scope and time:** a status line reads "Announcements addressed to you. Status: Published. As of 05-Dec-2026 10:00 (India time)."
  - With no connection, or after a failed refresh, the list stays and the line says how old it is, with **Try again**.
- **Totals:** a description list of announcements, unread and the range shown. The figures are the server's for the whole filtered view.
- **Status filter:** a labelled status filter. A filter with no match offers **Clear the filter**.
- **Columns:** "Published (IST)". A scheduled row shows when it goes out.
- **Detail:**
  - The heading takes focus, and **Close** returns to the list.
  - Delivery figures are a description list.
  - **Cancel** asks for the reason on the page and checks it before sending.
  - Each action shows its progress and sends a stable key.
  - A notice confirms the result and takes focus.
- **Targets:** 44 px everywhere; quiz radios are 1.5 rem.
- **Language:** all new text is in English and Hindi.

## Acceptance checks (`e2e/announcement-pages.spec.js`, "P131")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu at all three sizes | SE `p131-se` | on | Scope line, total 30, unread 30, "1–25 of 30" equal the server's; no Sent tab or New button; no overflow, 44 px targets, zero axe violations | Pass |
| Page bounds | SE | on | Older gives `page=2` with 5 rows from the server's offset 25; a reload keeps it | Pass |
| Open, then Back | SE | on | `page=2&a=<id>`, heading focused; unread is 29 on the page and on the server; Back closes it on page 2 | Pass |
| No data | SE | on | `status=EXPIRED` gives total 0 and an empty state; **Clear the filter** restores the list | Pass |
| Limited connectivity | SE | on | A changed filter offline keeps the 25 rows and says "No connection…"; it catches up when the connection is back | Pass |
| Cross-scope address | SE | on | `?view=all` shows the person's own 30 | Pass |
| Sender's drafts and schedule | PM `p131-pm` | on | `view=sent&status=DRAFT` shows the one draft; the scheduled one "goes out" at 09:00 IST | Pass |
| Cancel on the page | PM | on | A short reason is refused before sending; a valid one gives the focused notice and server status CANCELLED; **Close** keeps the filters | Pass |
| Person with no announcements | EMP | on | Total equals the server's | Pass |
| Flag off | SE | off | The route is gated and the menu entry is removed | Pass |

The existing `e2e/comcenter.spec.js` announcement scenario passes. Its two delivery assertions now read the description-list figures.

## For the module owner

- **Export:** the server has no export for announcements, so the page offers none. A CSV of the filtered view, with the delivery figures, needs a server endpoint.
- **Received view:** the list query reads at most 500 rows (`LIMIT 500`) before filtering and paging. A person with more than 500 announcements would see a capped total.
- **Due dates:** a date-only `publishAt` or `expiresAt` uses the end-of-day rule described in `audit-reports/p128`.

No role access or business effect was added. Visual approval is pending a page-owner review.
