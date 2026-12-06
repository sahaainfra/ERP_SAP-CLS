# P160 Item

The registered route is `/admin/items/item` (`?id=`), permission `mdm.record.view`, flag `ff.mdm.p0603`. The floorplan is Form (the object page of one item and its actions). The source is `ItemPage.jsx`. A steward of the item's category changes it, makes a new version (approved like a new item) or takes it out of use; everyone else reads it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p160-before-1280.png) | [After](p160-after-1280.png) |
| Tablet 768 × 1024 | [Before](p160-before-768.png) | [After](p160-after-768.png) |
| Phone 360 × 740 | [Before](p160-before-360.png) | [After](p160-after-360.png) |

The baseline was captured as PROCMGR at `66837834`. Findings:

- the **← Item Master** link was 18 px, and it went back to the plain list;
- `?tab=` was read but not written, so a reload or a link lost the open tab;
- Change, New version and Out of use were checked only by the browser and the server;
- a server error showed as one line, with no busy state while sending;
- each send had a new idempotency key (a retry after a lost answer could make a second new version);
- someone else's change gave a one-line conflict with nothing to do next.

## Hooks and services traced

- `useQuery` (`["mdm", "item", id]`; `["workflow", "instance", id]` via `GET /workflow/instances/:id` on Approvals), `usePageTitle` and `useQueryClient`.
- **`GET /mdm/items/:id`:** the item with `rowVersion`, versions, units, specification, resources, makes, where-used, price history, `canEdit` (steward) and `ratesMasked`.
- **`PUT /mdm/items/:id`** (idempotent): name, description, rate and reason, with `version`. A changed version is a 409; "Nothing was changed" is a 400.
- **`POST /mdm/items/:id/versions`** (key required): from today or later, with a justification of at least 10 characters; a second waiting version is a 409.
- **`POST /mdm/items/:id/status`:** ACTIVE ↔ INACTIVE, with a reason and `version`.

## Changes

- **Tab in the address** (`?tab=uoms`), with Back. An unknown tab opens Details.
- **Checked on the page** (`checkAction`): a name; a rate as rupees with up to 4 decimals; a base unit; a from-date of today or later; a justification of at least 10 characters; a reason of at least 5 characters. The error summary is focused and links to the field. Everything typed stays on any error.
- **Conflict:** "This item was changed by someone else", with the entries kept and **Reload the item**.
- **Once only:** one idempotency key per body. "No answer arrived" keeps the entries, and pressing again acts once.
- **Feedback:** the sending button shows "Saving…" and is disabled; a confirmation after each action ("Saved.", "Sent for approval…", "out of use…").
- **Navigation:** **← Item Master** returns to the list as it was left (P159), at 44 px; the action buttons say whether their form is open (`aria-expanded`).

## Acceptance checks (`e2e/item-lookup-pages.spec.js`, FR-05; `e2e/items.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Tab in the address | PROCMGR `p160-proc` | on | `?tab=uoms` survives a reload; Specification → `tab=spec` | Pass |
| Negative validation | PROCMGR | on | Empty name and a rate in words → summary focused with both; link focuses `#f-name`; description kept | Pass |
| Conflicting version | PROCMGR + `p160-proc2` | on | The other steward changes it first → "changed by someone else"; entries kept; Reload closes the form | Pass |
| Duplicate action | PROCMGR | on | First answer lost → "No answer arrived", rate kept; Save again → "Saved."; `rowVersion` + 1 exactly | Pass |
| Untouched draft / state rules | PROCMGR | on | New version from yesterday with "Bulk" → "today or a later date" and "at least 10 characters", entry kept; Out of use without a reason → "Say why" | Pass |
| Restricted role | SE `p160-se` | on | Item shown, no actions | Pass |
| Three sizes, menu entry and direct link | PROCMGR | on | Clean (also the form with errors); menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
