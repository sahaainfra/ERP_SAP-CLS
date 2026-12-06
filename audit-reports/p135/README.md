# P135 Policy Register

The registered route is `/collab/policies`, permission `pol.policy.view_all`, flag `ff.msg.p0505`. The floorplan is List report. Without `view_all` the server lists only the person's own policies; owners (HRMGR, CFO, QCMGR, PROCMGR, HSEE, ACCMGR, COMMGR, PCMGR) can create; DIR, AUD and SYSADM only view.

| Chromium viewport | Baseline | Updated | Policy open |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](p135-before-1280.png) | [After](p135-after-1280.png) | [Detail](p135-detail-1280.png) |
| Tablet 768 × 1024 | [Before](p135-before-768.png) | [After](p135-after-768.png) | [Detail](p135-detail-768.png) |
| Phone 360 × 740 | [Before](p135-before-360.png) | [After](p135-after-360.png) | [Detail](p135-detail-360.png) |

The baseline is `1edf5ba2`. The after captures show 30 synthetic policies of one owner, two of them approved.

## Hooks and services traced

- `useQuery(['pol','register', params])` → `GET /pol/policies` (`parsePolicyList`: `q`, `category`, `status`, `owner`, `review`, `limit` ≤ 100, `offset`), returning `rows`, `total`, `counts` (per status, after the filters), `canCreate`, `canSeeAll`.
- Detail `GET /pol/policies/:id`; acknowledgements `GET /pol/policies/:id/acknowledgements`; export `GET …/acknowledgements/export` (CSV); compare `GET …/compare`.
- `POST /pol/policies/:id/versions` (revise, 409 when a draft or approval exists) and `POST /pol/policies/:id/archive` (reason ≥ 5, 409 when archived or a version is being written). Both now take a stable key.

## Baseline findings

- Filters, the page and the size lived in memory; only `id` was in the address. The search ran on every key press. Any refresh error replaced the list.
- There was no count or range; the status counts were not shown.
- Archive used the browser prompt; a short reason was dropped silently. Revise had no progress or error state. The export had no error handling (a failure downloaded the error as the file).
- The open buttons were 28–40 px.

## Changes

- Filters (search, category, status, review, rows), the page and the open policy are in the address; a filter replaces the history entry, opening a policy adds one, Back closes it. A page past the end moves to the last page.
- The search waits 300 ms. "Showing x–y of N policies. As of … IST." with offline and failed-refresh states that keep the list, and **Try again**.
- Totals: a description list of all policies and each status, the server's figures for the filtered register. Empty results offer **Clear filters**. A scope line says whether the person sees every policy or their own.
- Detail: the heading takes focus, **Close**; archive asks for the reason on the page, checks it, shows progress and a focused notice; revise shows progress and the server's refusal; the export names its rows and version, uses the server's file, and shows its error with **Try the export again**.
- 44 px targets; all new text in English and Hindi.

## Acceptance checks (`e2e/policy-pages.spec.js`, "P135")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Menu entry, three sizes | HRMGR `p135-hr` | on | "Showing 1–25 of 30", totals equal the server's; no overflow, 44 px, zero axe | Pass |
| Page bounds | HRMGR | on | `page=2` shows 5 rows from offset 25; reload keeps it | Pass |
| Filters in the address | HRMGR | on | `status=ACTIVE` → 2 rows, total 2; search → `q=Helmet&status=ACTIVE`, 1 row | Pass |
| Empty result | HRMGR | on | Empty state with **Clear filters** restores the list | Pass |
| Offline | HRMGR | on | A filter changed offline keeps the rows and says so; it catches up online | Pass |
| Open, Back | HRMGR | on | `status=ACTIVE&id=…`, heading focused; Back closes and keeps the filter | Pass |
| Export | HRMGR | on | "Export 2 rows of version 1 (CSV)" downloads `policy-acknowledgements.csv`; a server failure shows its message and a retry | Pass |
| Conflicting version | HRMGR | on | A revision already started elsewhere: the server's refusal shows | Pass |
| Archive | HRMGR | on | Short reason refused on the page; a valid one archives (server ARCHIVED), versions kept | Pass |
| User without manage | AUD `p135-aud` | on | Detail visible; no New, Edit or Archive | Pass |
| Restricted role | EMP | on | Page refused; `GET /pol/policies` is 403 | Pass |

The existing `e2e/policies.spec.js` passes unchanged for the register.

## For the module owner

- The export covers one version's acknowledgements; there is no export of the register itself (needs an endpoint).
- `counts` are computed after the filters, so they describe the filtered register, not the company.
