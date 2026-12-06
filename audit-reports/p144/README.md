# P144 Units of Measure

The registered route is `/admin/master-data/common/uom`, permission `mdm.record.view`, flag `ff.mdm.p0602`. The floorplan is Report. Editing needs `mdm.uom.edit` (PROCMGR). The source is `CommonMasterPage.jsx`, which is shared by the 13 common master routes, so its changes were reviewed as one diff.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p144-before-1280.png) | [After](p144-after-1280.png) |
| Tablet 768 × 1024 | [Before](p144-before-768.png) | [After](p144-after-768.png) |
| Phone 360 × 740 | [Before](p144-before-360.png) | [After](p144-after-360.png) |

- **Baseline:** taken at `e907b4bf`.
- **After:** the register filtered to Weight, from a deep link.
- **More captures:** `p144-after-form-*` and `p144-after-retire-*`.

## Hooks and services traced

- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status` (current, all or pending), the master's filter keys, `limit` up to 200 (default 50) and `offset`. Returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`uom` master:** key `code`; category filter; not dated; no approval.
- **Create:** a duplicate → 409.
- **Update:** a version mismatch → 409.
- **Retire:** a reason of at least 5 characters, plus the version.
- **Kept as is:** effective dates and the row history, the system/company source, and the sync of units to `core_uoms`.

## Baseline findings

- **Export was capped:** Export CSV asked for one page of 200 rows, so a larger master was cut off without notice.
- **Retire used the browser prompt:** a short reason was dropped without a message, and each press sent a fresh key.
- **Address state:** filters, page and open row were kept in memory, and Back left the page.
- **Status:** a refresh error replaced the register. There was no as-of or fetched time, and the total was plain text.
- **Targets:** the Open buttons were 28 px and the import link 15 px. The table's Open buttons had no row in their names.
- **Form:** browser validation only, no summary, a fresh key per press and no handling of a 409.

## Changes (shared by all 13 pages)

- **Address state:** the first register keeps search (waits 300 ms), filter, as-of, show, page size, page and open row in the address.
  - Opening a row is a history step, its heading gets focus, and Back closes it.
  - A second register on the same page (districts, exchange rates) keeps its own state.
- **Totals:** a `<dl>` with the matching rows, the rows shown and the in-force date (dated masters).
- **Status line:** fetched time in IST. Offline or failed-refresh states keep the rows and offer **Try again**. **Clear filters** appears when filters are set.
- **Pager:** **Previous**, **Page x of y**, **Next** and the page size.
- **Export:** **Export N rows (CSV)** asks for every page of 200, so it holds every matching row.
  - Progress is shown while it runs.
  - A failure is shown with **Try again**.
  - The file name carries the as-of date, and cells are guarded against formulas.
- **Retire:** asked on the page with a checked reason (at least 5 characters) and a stable key. A 409 reloads the row.
- **Row form:**
  - **Client checks:** required fields, numbers and milestone lists, and for statutory masters the date and justification.
  - **Error summary** links to `#f-<field>`.
  - **One key per body.**
  - **Lost answer:** "No answer arrived".
  - **Version conflict (409):** keeps the values.
  - **Cancel and Escape:** if the form has been changed, they ask first.
- **Layout:** 44 px targets, including the Open buttons (named with their row) and the import link. English and Hindi text.

## Acceptance checks (`e2e/master-data-pages.spec.js`, "P144")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Deep link `?filter=WEIGHT` | PROCMGR `p144-proc` | on | Filter set; rows = total (capped at 25); export button names the count; three sizes clean | Pass |
| Open row and Back | PROCMGR | on | `row=` in the address, heading focused; Back closes, filter kept | Pass |
| Export past 200 | PROCMGR | on | 450 synthetic rows → requests at offsets 0, 200 and 400; the CSV has 451 lines | Pass |
| Negative validation | PROCMGR | on | Empty form → summary names Code; "fifty" → number error; values kept | Pass |
| Lost answer | PROCMGR | on | "No answer arrived"; pressing again → one `BAG50` | Pass |
| Retire | PROCMGR | on | Empty reason refused on the page; a valid reason retires; the row leaves the in-force list | Pass |
| Restricted role | EMP `p144-emp` | on | Page refused; no rows shown | Pass |
| Menu entry and direct link | PROCMGR | on | Menu link present | Pass |

- `e2e/common-masters.spec.js` passes. Its IFSC check now picks the first of two matches, because the message also shows in the summary.
- `e2e/common-masters-screenshots.spec.js` passes.

## For the module owner

- **Server export:** the CSV is built on the page from pages of 200. A server CSV like `/mdm/masters/:type/records/export` would avoid the round trips for HSN/SAC.
- **EMP cannot open common masters:** the role has no `mdm.record.view`, although the source comment says everyone reads them.
