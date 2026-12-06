# P138 Policy-to-Protocol Drafts

The registered route is `/admin/policy-drafts`, permission `pol.draft.view` (DIR, SYSADM, ITADM), flag `ff.msg.p0505`. The floorplan is List report. Reviewing a draft needs the owning engine's permission; dismissing needs the same (`canReview`).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p138-before-1280.png) | [After](p138-after-1280.png) |
| Tablet 768 × 1024 | [Before](p138-before-768.png) | [After](p138-after-768.png) |
| Phone 360 × 740 | [Before](p138-before-360.png) | [After](p138-after-360.png) |

The baseline is `1edf5ba2` (the before capture is the empty worklist). The after captures show three control-point drafts from an approved purchase policy.

## Hooks and services traced

- `GET /pol/drafts` (`parseDraftList`: `type`, `state`, `q`) → every matching row oldest first with `ageDays` and `canReview`, `counts` (after the filters) and `types`. There is no server paging.
- `POST /pol/requirements/:id/dismiss` (reason ≥ 5); the page now sends a key made from the requirement and the reason.

## Baseline findings

- Filters in memory; search on every key press; any refresh error replaced the page.
- Dismiss used the browser prompt; a short reason was dropped silently; no progress state; a fresh key per press.
- The totals were divs without a list; "Gone or replaced" had no total. No count or range.

## Changes

- Search, kind, state and page in the address; the search waits 300 ms; **Clear filters**.
- Totals as a description list (draft, waiting, activated, gone, dismissed) — the server's counts for the filtered list. "Showing x–y of N drafts. As of … IST." with offline and failed-refresh states that keep the list. The rows are paged 25 at a time on the page from the server's full list, so the range always matches the server's rows.
- Dismiss asks for the reason in the row, checks it, shows progress, sends a stable key and a notice. A disabled review button says which permission is needed.
- 44 px targets; English and Hindi.

## Acceptance checks (`e2e/policy-pages.spec.js`, "P138")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Menu entry, three sizes | SYSADM `p138-sys` | on | Totals equal the server's; "Showing 1–3 of 3 drafts"; no overflow, 44 px, zero axe | Pass |
| Filters in the address | SYSADM | on | `q=single-source` → 1 row, survives reload; no-match state with **Clear filters** | Pass |
| Dismiss | SYSADM | on | Short reason refused; lost answer pressed again dismisses once (server DISMISSED 1) | Pass |
| Reviewer without the engine permission | ITADM | on | Worklist visible; no Dismiss | Pass |
| Restricted role | EMP | on | Page refused; `GET /pol/drafts` is 403 | Pass |

`e2e/policies.spec.js` (draft on the worklist, `pdr-sum-draft`) passes unchanged.

## For the module owner

- `/pol/drafts` has no paging or export; a long worklist is sent whole. An endpoint with `limit`/`offset` would let the page page on the server.
