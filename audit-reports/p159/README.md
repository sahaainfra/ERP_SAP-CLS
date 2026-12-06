# P159 Item Master

The registered route is `/admin/items`, permission `mdm.record.view`, flag `ff.mdm.p0603`. The floorplan is List report. The source is `ItemMasterPage.jsx`: a category tree beside the shared `ListReport` (`mdm.items`, `GET /mdm/items/register`). The steward of a category (PROCMGR for materials) changes its items; everyone with `mdm.record.view` reads them. Rates are hidden from people without `mdm.item.rate.view`, in the list and its exports.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p159-before-1280.png) | [After](p159-after-1280.png) |
| Tablet 768 × 1024 | [Before](p159-before-768.png) | [After](p159-after-768.png) |
| Phone 360 × 740 | [Before](p159-before-360.png) | [After](p159-after-360.png) |

The baseline was captured as PROCMGR at `66837834`. Findings:

- the tree's category buttons and the List Report's chips, sort buttons and menus were 28–35 px; the links under the tree were 15 px on a phone;
- `?category=` was read but not written back, and the list's search, sort and page lived only in memory, so opening an item and coming back lost them;
- the chosen category was shown only by the pressed button;
- on a phone the whole tree, every category a button, stood above the list;
- axe found no issue in the baseline. Once a category was chosen, the muted item count on the pressed button failed contrast.

## Hooks and services traced

- `usePageTitle`, `useSession` (`mdm.item.migrate` for the migration link) and `useQuery` (`["mdm", "items", "categories"]`).
- **`GET /mdm/item-categories`:** the tree with item counts.
- **`GET /mdm/items/register`** (List Report): `q`, `sort`, `page`, `pageSize` and `filter[key][op]`. The category is sent as the context filter `categoryId in <the category and its sub-categories>`.
- **Exports:** `mdm.items` XLSX/CSV/PDF through the list export, with the rate hidden by permission. Unchanged.

## Changes

- **`ListReport` `address` (opt-in, `platform/list/state.js` `writeListAddress`/`listFromSearch`):** the list's search, sort, page, page size and the person's own filters are written to the address with replaceState and read back on load. The page's other parameters are kept. Off by default, so the other 163 List Reports are unchanged. Unit-tested in `tests/list.test.js`.
- **Category in the address**, with Back. The open list's address is remembered when an item is opened, so the item's **← Item Master** link returns to the same category, search and page.
- **Scope line:** "Showing the items of Cement (2 items in it)", or "…and its N sub-categories", with **All categories**. A category that is not this company's is said, and all items are shown.
- **Phone:** below 900 px the tree folds behind **Show categories · Cement** (`aria-expanded`). Choosing a category folds it again.
- **Layout:** 44 px targets for the tree, its links and the List Report's controls on this page; the pressed category keeps its count readable.

## Acceptance checks (`e2e/item-lookup-pages.spec.js`, FR-04; `e2e/items.spec.js`; `e2e/list.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Category in the address | PROCMGR `p159-proc` | on | `?category=<Cement>` → scope line; rows = server `filter[categoryId][in]` answer | Pass |
| Search in the address | PROCMGR | on | Search "OPC" → `q=OPC` with the category kept; 1 row | Pass |
| Back from an item | PROCMGR | on | Open the item, **← Item Master** → same category, search and row | Pass |
| Phone tree | PROCMGR | on | At 360 px the tree is folded behind a button naming Cement; **All categories** clears the scope and the address | Pass |
| Unknown category | PROCMGR | on | `?category=999999` → said; all items shown | Pass |
| Three sizes, menu entry and direct link | PROCMGR | on | No overflow, targets ≥ 44 px, axe clean; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.

## For the module owner

- **Address state for other lists:** other List Reports can turn on `address` one by one. Each needs its own check that its parameter names do not clash with the page's.
- **Shared targets:** `ListReport` controls below 44 px are fixed here only, scoped to this page. A platform-wide change belongs to the list owner.
