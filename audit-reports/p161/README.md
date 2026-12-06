# P161 New Item

The registered route is `/admin/items/new`, permission `mdm.record.view`, flag `ff.mdm.p0603`. The floorplan is Form (a four-step wizard: category and type, specification, name, units and tax, review). The source is `NewItemPage.jsx`. Anyone who may see the catalogue asks for an item; the steward of its category approves it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p161-before-1280.png) | [After](p161-after-1280.png) |
| Tablet 768 × 1024 | [Before](p161-before-768.png) | [After](p161-after-768.png) |
| Phone 360 × 740 | [Before](p161-before-360.png) | [After](p161-after-360.png) |

The baseline was captured as SE at `e40d3d5a`. Overflow, targets and axe were clean on the page. Findings:

- a draft kept in the browser was put back silently, so last week's half-finished item could be sent by mistake;
- the step was not in the address, so a reload went back to step 1;
- the checks were one line ("Choose the category and type"); errors did not link to their field, and an attribute or unit row with a mistake was not named;
- a unit factor, HSN or rate in words reached the server;
- Cancel threw the draft away without asking;
- each send had a new idempotency key (a retry after a lost answer could make a second request), and there was no busy state.

## Hooks and services traced

- `useQuery` (`["mdm", "items", "categories"]`, `["mdm", "common", "uom", "all"]`), `usePageTitle`, `navigateTo`; the draft is in `localStorage` (`erp.mdm.new-item`).
- **`GET /mdm/item-categories`:** the tree with each category's attribute template, item types, code prefix, steward and default HSN.
- **`POST /mdm/items/check`:** the server's field errors and the near-identical items of the category (FR-07).
- **`POST /mdm/items`** (key required, 202): the request with `acknowledgeDuplicates`; `DUPLICATE_WARNING` when duplicates were not acknowledged. The workflow goes to the steward.

## Changes

- **Step in the address** (`?step=specification|units|review`).
- **Draft offered, not used:** "A draft from <time> (<name>) is kept" with **Resume** (at its step) or **Start again**; Next waits for the choice. The draft is stored with its step and time.
- **Checked on the page** (`checkStep`): category and type; required attributes by label; numbers as numbers; a name and a base unit; each other unit with a factor above zero (not the base unit, not twice); HSN/SAC of 4 to 8 digits; rate, reorder level and quantity as numbers; shelf life in days. The error summary links to the field (`#f-spec-<key>`, `#f-uoms-<i>-factorToBase`); the server's check lands on the same fields.
- **Start again asks on the page** (Keep the draft / Start again).
- **Once only:** one key per body; "No answer arrived" keeps everything and sending again makes one request. "Checking…" and "Sending…" while busy.
- 44 px targets for the wizard's controls.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-01; `e2e/items.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Error summary | SE `p161-se` | on | Next with nothing chosen → summary; its link focuses `#f-categoryId` | Pass |
| Negative validation | SE | on | Required "IS standard"; no name, the base unit as other unit, factor "abc", HSN "25AB" → named; HSN link focuses the field; entries kept | Pass |
| Untouched draft | SE | on | Reload → draft offered with its name, Next disabled; Resume → `step=units` with the name | Pass |
| Start again asked | SE | on | Cancel → asks; Keep the draft keeps the name | Pass |
| Duplicate action | SE | on | First answer lost → "No answer arrived", justification kept; send again → item page; exactly one request with that name | Pass |
| Restricted role | — | on | The wizard only asks; approval stays with the steward (unchanged) | Pass |
| Three sizes, menu entry and direct link | SE | on | Clean at the units step with errors; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
