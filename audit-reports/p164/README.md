# P164 Resource Rate Library

The registered route is `/admin/rate-library`, permission `mdm.analyse.view`, flag `ff.mdm.p0606`. The floorplan is List report (rates by item, state, project and date, with their source). The source is `RateLibraryPage.jsx`. The estimator (`mdm.rate.edit`) adds and retires rates; the quantity surveyor and project controls read them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p164-before-1280.png) | [After](p164-after-1280.png) |
| Tablet 768 × 1024 | [Before](p164-before-768.png) | [After](p164-after-768.png) |
| Phone 360 × 740 | [Before](p164-before-360.png) | [After](p164-after-360.png) |

The baseline was captured as EST at `e40d3d5a`, with the new-rate form open. Findings:

- New rate, Choose an item and the Excel link were 20 to 28 px;
- filters and page were not in the address (a reload or Back lost them);
- no total, no filter summary, no export, and the source reference of a rate was not shown;
- the new rate was checked only by the server, as one line; each press had a new key;
- Retire used the browser's prompt;
- a failed refresh replaced the rows.

## Hooks and services traced

- `useQuery` (`["mdm", "rates", "library", filters, page]`), `useQueryClient`, `ItemSelector`.
- **`GET /mdm/resource-rates`:** `q`, `itemId`, `region`, `projectId`, `asOf`, `status`, `basis`, `limit` ≤ 200, `offset` → `{rows, total, canEdit, bases}`.
- **`POST /mdm/resource-rates`** (idempotent): rate (4 decimals), unit, source and reference, from-date; the rate in force for the same item, state and project ends the day before. The same item, state, project and date again is a 409; a work item is refused.
- **`POST /mdm/resource-rates/:id/retire`** (idempotent): a reason.

## Changes

- **Address:** `q`, `region`, `basis`, `asOf`, `status` and `page`, with Back.
- **Totals:** matching rates, the range shown, and the filters said; the time of reading.
- **Export** of every matching row (200 at a time) with state, project, source and source reference, from and to; logged with the filters.
- **New rate checked on the page** (`checkRate`): an item, a unit code, a rate above zero with up to 4 decimals, a state of 2 or 3 letters, a date. The summary links to the field; entries are kept on any error, a duplicate included.
- **Once only:** one key per body; "No answer arrived" keeps the entries. **Retire** asks on the page for a reason of at least 5 characters.
- **Stale:** a failed refresh keeps the rows with **Try again**; nothing matching is said, with **Clear filters**. 44 px targets.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-04; `e2e/rate-analysis.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Filters match the server | EST `p164-est` | on | `?region=MH&basis=QUOTATION&status=` → total and rows as the API; summary says state and source | Pass |
| Export | EST | on | CSV rows = total + header; the reference Q-7250 is in it | Pass |
| Date boundary | EST | on | In force on 31-03-2026 → 7,100.00; on 01-04-2026 → 7,250.00; reload keeps the filters | Pass |
| Empty result | EST | on | Nothing matches → said; Clear → plain address | Pass |
| Negative validation | EST | on | Unit "MT 1", rate −5, state "M1" → summary; Rate link focuses `#f-rate`; −5 kept | Pass |
| Duplicate record | EST | on | Same item, MH, 01-04-2026 → "already has a rate"; entries kept | Pass |
| Duplicate action | EST | on | First answer lost → "No answer arrived"; again → one rate from 01-07-2026 | Pass |
| Restricted roles | QS `p164-qs`, SE `p164-se` | on | QS reads with no New or Retire; SE sees no rows | Pass |
| Three sizes, menu entry | EST | on | Clean with the form and its errors; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
