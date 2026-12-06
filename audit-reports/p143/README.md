# P143 Master Records

The registered route is `/admin/master-data/records`, permission `mdm.record.view`, flag `ff.mdm.p0601`. The floorplan is Form, opened from the record list. Editing needs `mdm.record.edit`, and a sensitive field goes to the steward. The acceptance roles are master steward and checker.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p143-before-1280.png) | [After](p143-after-1280.png) |
| Tablet 768 × 1024 | [Before](p143-before-768.png) | [After](p143-after-768.png) |
| Phone 360 × 740 | [Before](p143-before-360.png) | [After](p143-after-360.png) |

- **Baseline:** taken at `e907b4bf` (an empty list).
- **After:** the new-record form with the error summary for a date in the past.
- **More captures:** `p143-after-list-*` (page 2 of 27 synthetic partners) and `p143-after-record-*` (the record after a reload).

## Hooks and services traced

- **`GET /mdm/masters/:type/records`** (`parseRecordList`): `q`, `status`, `maxScore`, `asOf`, `sort` (code, name, score, changed), `limit` up to 200, and `offset`. Returns `{rows, total, canEdit}`.
- **`POST .../records`** (`idempotentRequired`):
  - missing fields → 400 with the field key;
  - a duplicate → `DUPLICATE_WARNING` or `DUPLICATE`.
- **`PUT .../records/:id`**:
  - a version mismatch → 409;
  - a change already waiting → 409;
  - nothing changed → 400 `data`;
  - a date in the past → 400;
  - a justification is required when approval is needed.
- **`POST .../status`** and **`POST .../review`**.
- **Kept as is:** the lookup prefix `/mdm/lookups/`, effective dates, versions and the approval route.

## Baseline findings

- **List:** the search, the score filter and the page were not in the address, and there was no page control past 50 rows. Opening a record replaced the history entry, so Back left the page.
- **Status line:** no count and no as-of time. A refresh error replaced the list.
- **Form:** server errors only, with no summary. Each press sent a fresh key. A version conflict showed only text, and Cancel dropped the values.
- **Status and review:** no client checks, no busy state and no notice.

## Changes

- **Address state:** master, search (waits 300 ms), status, score, as-of, sort and page are kept in the address.
  - Filters replace the history entry; opening a record adds one, so Back returns to the same list.
  - **Clear filters** resets them, and a page past the end moves to the last page.
- **Paging on the server:** 25 rows a page, with **Previous**, **Page x of y** and **Next**.
- **Status line:** "Showing x–y of N … records", the date the records are shown as of, and the fetched time in IST. Offline or failed-refresh states keep the list and offer **Try again**.
- **Form:**
  - **Client checks:** required fields, the applies-from date not in the past, and a justification of at least 10 characters when approval is needed.
  - **Error summary** links to `#f-<field>`.
  - **One key per body.**
  - **Lost answer:** "No answer arrived" keeps the values.
  - **Version conflict (409):** keeps the values and offers **Reload the record**.
  - **Cancel and Escape:** if the form has been changed, they ask first.
- **Status dialog:** the same checks, its own field ids, a stable key and a busy state.
- **Review:** a busy state, a key and a notice.
- **Read-only:** a viewer sees a note.
- **Layout:** 44 px targets and phone cards. English and Hindi text.

## Acceptance checks (`e2e/master-data-pages.spec.js`, "P143")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Deep link `?sort=name&page=2` | PROCMGR `p143-proc` | on | "Page 2 of 2", "Showing 26–27 of 27"; three sizes clean | Pass |
| Search and Back | PROCMGR | on | `q=` in the address; opening a record adds `id=`; Back restores the search | Pass |
| Negative validation | PROCMGR | on | Empty form → summary with Name and Justification, link focuses `#f-name`; past date refused, values kept | Pass |
| Lost answer | PROCMGR | on | "No answer arrived"; pressing again → one submitted record | Pass |
| Conflicting version | PROCMGR | on | Changed elsewhere → conflict banner, typed e-mail kept, reload shows the other value | Pass |
| Restricted role | EMP `p143-emp` | on | Page refused (`mdm.record.view`), no record shown | Pass |
| Menu entry and direct link | PROCMGR | on | Menu link present | Pass |

`e2e/mdm.spec.js` (similar partner flagged, ack, merge; change from a later date) passes unchanged.

## For the module owner

- **EMP cannot open records:** the role has no `mdm.record.view`, though the page says "everyone reads". That is decided by the role templates and was left unchanged.
- **Read-only note while waiting:** a record waiting for approval shows the read-only note to its requester. A "waiting for approval" note would be clearer and would need `canEdit` to state the reason.
