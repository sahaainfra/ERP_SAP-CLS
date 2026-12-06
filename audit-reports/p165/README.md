# P165 Schedule of Rates

The registered route is `/admin/schedule-of-rates`, permission `mdm.analyse.view`, flag `ff.mdm.p0606`. The floorplan is Form (the schedules in editions, and the items of the chosen edition). The source is `SchedulesOfRatesPage.jsx`. The estimator creates a schedule, adds items to its draft edition, puts it in use and starts the next edition; others read them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p165-before-1280.png) | [After](p165-after-1280.png) |
| Tablet 768 × 1024 | [Before](p165-before-768.png) | [After](p165-after-768.png) |
| Phone 360 × 740 | [Before](p165-before-360.png) | [After](p165-after-360.png) |

The baseline was captured as EST at `e40d3d5a`, with an edition open. Findings:

- New schedule, the schedule buttons and the Excel link were 20 to 28 px;
- the open edition and the search were not in the address;
- the new schedule was checked only by the server; errors were one line; no key per body and no busy state;
- the paste was sent without showing what would go (lines left out, a code twice);
- **Put in use** acted at once with a fixed reason; **New edition** chose the next year without asking;
- an inline padding length for the item hierarchy; English-only status labels.

## Hooks and services traced

- `useQuery` (`["mdm", "rates", "books"]`, `["mdm", "rates", "book", id, search]`), `useQueryClient`, `parseSorRows`.
- **`GET /mdm/sor-books`**, **`GET /mdm/sor-books/:id?q=`:** books with editions and status; the items of one edition with `total` and `canEdit` (draft only).
- **`POST /mdm/sor-books`** (idempotent): code `^[A-Z0-9][A-Z0-9-]{1,19}$`, name ≥ 3, authority, year 1990–2100, state. A code that exists is a 409.
- **`PUT /mdm/sor-books/:id/items`** (idempotent): 1 to 5000 items; a code twice is refused; only a draft takes items.
- **`POST /mdm/sor-books/:id/activate`** (reason ≥ 5) supersedes the edition in use; **`POST /mdm/sor-books/:id/editions`** copies the items into a new draft; a second open draft is a 409.

## Changes

- **Address:** `book` and `q`; an unknown schedule is said.
- **New schedule checked on the page** (`checkBook`) with an error summary linking to the field; entries kept on any error, a duplicate code included.
- **Paste preview** (`pastePreview`): rows to send, lines left out, codes twice (which hold the button).
- **Put in use** asks on the page, says what is superseded and needs a reason; **New edition** asks for its year. Edition numbers and the earlier edition stay as they were.
- **Once only:** one key per body for create, items, put in use and new edition; "No answer arrived" keeps the entries; "Sending…" while busy.
- Read-only notice for a reader; status labels translated; hierarchy by class; 44 px targets.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-05; `e2e/rate-analysis.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Negative validation | EST `p165-est` | on | "DSR DL", "DS", "25" → summary; Year link focuses `#f-year`; code kept | Pass |
| Duplicate record | EST | on | DSR-DL again → "start a new edition"; name kept | Pass |
| Duplicate action | EST | on | First answer lost → "No answer arrived"; again → one SOR-MH | Pass |
| Paste preview | EST | on | A line without description and 5.1.2 twice → "2 rows…1 lines", Add disabled; a clean paste adds 2 items | Pass |
| Address | EST | on | `book` and `q=6.1` survive a reload (1 item) | Pass |
| Put in use, new edition | EST | on | No reason → "at least 5 characters"; with one → in use; New edition 2027 → edition 2 draft; API: 1 ACTIVE, 2 DRAFT | Pass |
| Unknown record | EST | on | `?book=999999` → said | Pass |
| Restricted role | QS `p165-qs` | on | Read-only notice, edition shown, no New or paste | Pass |
| Three sizes, menu entry | EST | on | Clean with the form and its errors; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
