# P163 Item Migration

The registered route is `/admin/items/migration`, permission `mdm.item.migrate`, flag `ff.mdm.p0603`. The floorplan is Report (the free-text materials of before, where they were found, and what they map to). The source is `ItemMigrationPage.jsx`. The purchase manager maps an old material to an item, or starts a new item from it; the old records keep their text.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p163-before-1280.png) | [After](p163-after-1280.png) |
| Tablet 768 × 1024 | [Before](p163-before-768.png) | [After](p163-after-768.png) |
| Phone 360 × 740 | [Before](p163-before-360.png) | [After](p163-after-360.png) |

The baseline was captured as PROCMGR at `e40d3d5a`. Overflow, targets and axe were clean on the page. Findings:

- no scope, filter or search: every row at once, with one "still to map" count;
- no totals of what was shown, no time of reading and no export;
- a mapping had a new key on each press and no busy state; a failure was one line at the top, away from its row;
- a failed refresh replaced the rows with an error.

## Hooks and services traced

- `useQuery` (`["mdm", "items", "migration"]`), `useQueryClient`, `navigateTo` (to New Item with `legacySource` and `legacyKey`).
- **`GET /mdm/items/migration`:** the item codes of the calculation engine's conversions and the sample request lines grouped by description and unit, each with uses, mapped item, waiting request and the server's suggestion.
- **`POST /mdm/items/migration/map`** (idempotent): `{source, key, itemId}`; refused for an item not in force, a material already mapped, or a conversion to an item with another code.

## Changes

- **Address:** `source` (all, conversions, sample request lines), `show` (still to map, mapped, waiting, all) and `q`; Back restores them.
- **Totals** of what is shown (materials, uses, still to map, mapped, waiting) with the filters said, and the time the list was read.
- **Export** of the shown rows (CSV, logged with the filters); **Clear filters**; "nothing matches" said.
- **Once only:** one key per row and body; "Mapping…" on the row; a failure is said on its row ("No answer arrived" when the answer was lost).
- **Stale:** a failed refresh keeps the rows with **Try again**.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-03; `e2e/items-screenshots.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Scope and filters from the address | PROCMGR `p163-proc` | on | `?source=sample-request-line&show=open` → 3 materials, 4 uses (two lines of one material) as the server says | Pass |
| Export | PROCMGR | on | CSV with a header and 3 rows | Pass |
| Empty result | PROCMGR | on | A search for nothing → said, in the address; Clear → all rows | Pass |
| Duplicate action | PROCMGR | on | First answer lost → "No answer arrived" on the row; again → mapped to the item once; Mapped = 1 | Pass |
| Restricted role | SE `p163-se` | on | No rows (no `mdm.item.migrate`) | Pass |
| Three sizes, menu entry | PROCMGR | on | Clean; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
