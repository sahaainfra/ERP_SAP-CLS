# P162 Item Categories & Attribute Templates

The registered route is `/admin/items/categories`, permission `mdm.record.view`, flag `ff.mdm.p0603`. The floorplan is Form (a tree and the form of the chosen category with its attribute template). The source is `ItemCategoriesPage.jsx`. A holder of `mdm.item.category.edit` (the purchase manager) keeps the categories; everyone else reads them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p162-before-1280.png) | [After](p162-after-1280.png) |
| Tablet 768 × 1024 | [Before](p162-before-768.png) | [After](p162-after-768.png) |
| Phone 360 × 740 | [Before](p162-before-360.png) | [After](p162-after-360.png) |

The baseline was captured as PROCMGR at `e40d3d5a`. Findings:

- 21 tree buttons were 28 px high and the "Items of this category" link 15 px;
- axe: colour contrast of the count in the selected category;
- the open category was not in the address;
- the server's checks came back as one line; attribute rows with mistakes were not named or linked;
- someone else's save was overwritten (no version was sent);
- choosing another category dropped unsaved edits without asking;
- inline margins for the depth of the tree.

## Hooks and services traced

- `useQuery` (`["mdm", "items", "categories"]`, `["mdm", "items", "category-history", id]`), `useQueryClient`, `usePageTitle`.
- **`GET /mdm/item-categories`:** the tree with `rowVersion`, `canEdit` and the item types.
- **`POST /mdm/item-categories`** and **`PUT /mdm/item-categories/:id`** (idempotent): the category with `version`. A changed version is a 409 ("This category was changed by someone else"), and so is a code that exists.
- **`GET /mdm/item-categories/:id/history`:** the audit of the category.

## Changes

- **Address:** `?category=<id>` or `?new=<parent id>`; an unknown id is said.
- **Checked on the page** (`checkCategory`): code, name, prefix of 2 to 6 letters, at least one item type, HSN of 4 to 8 digits, each attribute's key (a key twice names the first row), label and choices, and a reason. The summary links to the field.
- **Conflict:** the version is sent; a 409 keeps the edits and offers **Reload the category**.
- **Unsaved edits** are asked about (Stay / Discard) before another category opens; the browser warns on leaving.
- **Once only:** one key per body; "No answer arrived" keeps the edits. Busy state while saving.
- Read-only notice for a reader; 44 px tree buttons and links; depth by class; contrast fixed in the selected node.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-02; `e2e/items.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Direct link | PROCMGR `p162-proc` | on | `?category=<Cement>` opens it; count matches the server's tree | Pass |
| Negative validation | PROCMGR | on | A key twice, no label, an enum without choices, no reason → named; Reason link focuses `#f-reason` | Pass |
| Unsaved edits | PROCMGR | on | Another category → asked; Stay keeps the added attribute row | Pass |
| Conflicting version | PROCMGR + `p162-proc2` | on | The other manager saves first → Reload offered, name kept; Reload shows their HSN 2523 | Pass |
| Restricted role | SE `p162-se` | on | Read-only notice; no Save or New | Pass |
| Three sizes, menu entry | PROCMGR | on | Clean with the error summary; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
