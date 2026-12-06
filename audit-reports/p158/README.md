# P158 Lookup List Manager

The registered route is `/admin/master-data/lookup-manager`, permission `mdm.lookup.edit`, flag `ff.mdm.p0602`. The floorplan is List report. The source is `LookupListManagerPage.jsx` (own page). The system administrator (SYSADM) keeps the values of each lookup list (English and Hindi labels, order, active); values are never deleted.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p158-before-1280.png) | [After](p158-after-1280.png) |
| Tablet 768 × 1024 | [Before](p158-before-768.png) | [After](p158-after-768.png) |
| Phone 360 × 740 | [Before](p158-before-360.png) | [After](p158-after-360.png) |

The baseline was captured as SYSADM at `66837834`. Findings:

- the move up/down buttons were 28 px;
- only `?list=` was read from the address, and choosing a list did not write it back;
- no totals and no search or filter of the values;
- the grid was checked only by the browser (`required`) and the server; a duplicate code came back as one line;
- switching list or leaving dropped unsaved edits silently;
- **Undo changes** refetched instead of restoring what was read;
- each save had a new idempotency key, so a retry after a lost answer could not be told apart;
- the save sent no versions: a second administrator's change in between was overwritten without a word.

## Hooks and services traced

- `usePageTitle`, `useQuery` (`["mdm", "lists"]`, `["mdm", "list", code]`) and `useQueryClient`.
- **`GET /mdm/lookup-lists`:** the lists with their value counts and `canEdit` (`mdm.lookup.edit`).
- **`GET /mdm/lookup-lists/:list?all=true&lang=en`:** the values with `id` and `rowVersion`.
- **`PUT /mdm/lookup-lists/:list`** (idempotent): `{values, reason}`. New values are added, changed ones updated, missing ones made inactive, all in one transaction with the audit of each row.

## Changes

- **Address:** `list`, `q` (search) and `show` (all, active or switched off) are kept with replaceState and Back. The grid shows the matching values; new rows always show.
- **Totals** (`<dl>`): values, active, switched off, shown, Filters and unsaved changes (or "Order changed"). There is a link to the Lookup Lists register for export.
- **Checked on the page** (`checkList`): a code for a new value (capitals, digits and `_`), an English label, no code twice ("CLEAR is already in row 1"), and a reason. The error summary is focused and links to the cell.
- **Unsaved edits:** switching list asks first (**Stay on this list** or **Discard and switch**); leaving the page warns (`beforeunload`); **Undo changes** restores what was read.
- **Conflict** (server, optional `seen`): the save carries `code → "id:rowVersion"` as read. If someone else changed, added or removed a value since then, the save is refused with a 409 naming the values, and the edits stay. **Reload the list** shows theirs. The id counts because a company's change to a system value becomes a new row.
- **Once only:** one idempotency key per body. "No answer arrived" keeps the edits, and Save again saves them once.
- **Other:** a failed reload keeps the grid with **Try again**; the save shows its busy state; the saved note gives the IST time.
- **Layout:** 44 px targets, the checkbox in a labelled 44 px row, and filters stacked on a phone.

## Acceptance checks (`e2e/item-lookup-pages.spec.js`, FR-03; `tests/mdm.test.js` "P158"; `e2e/common-masters.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Address, totals, search | SYSADM `p158-sys` | on | `?list=WEATHER&q=rain`; totals = server; shown = server values matching "rain"; `show=inactive` → "No value matches" | Pass |
| Negative validation | SYSADM | on | Label without a code, a code already in row 1, no reason → summary focused with all three; link focuses the cell; entries kept | Pass |
| Untouched draft | SYSADM | on | Switching list with 2 unsaved changes → asked; **Stay** keeps them | Pass |
| Conflicting version | SYSADM + `p158-sys2` | on | The other administrator saves first → "Someone else changed this list"; reason and new code kept; Reload shows their label, nothing unsaved | Pass |
| Duplicate action | SYSADM | on | First answer lost → "No answer arrived"; Save again → "1 added"; the server has one DUST | Pass |
| Restricted role | ACCMGR `p158-acc` | on | "You do not have access" (the route needs `mdm.lookup.edit`) | Pass |
| Server | SYSADM ×2, ACCMGR | n/a | `seen` out of date → 409, nothing saved; same key twice → saved once; ACCMGR → 403 | Pass |
| Three sizes, menu entry and direct link | SYSADM | on | Clean (also with the error summary); menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.

## For the module owner

- **Server export of one list:** the manager links to the Lookup Lists register for CSV. A per-list Excel round trip (export, edit, import with the same `seen` check) would suit long lists.
