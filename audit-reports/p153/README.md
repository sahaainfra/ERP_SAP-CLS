# P153 Statutory Changes

The registered route is `/admin/master-data/statutory`, permission `mdm.record.view`, flag `ff.mdm.p16608`. The floorplan is Form. The source is `StatutoryPage.jsx` (own page). The question "what applies on a date" (GST by HSN, TDS by nature and payee) plus the statutory due dates and the change report; read-only, no business effect.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p153-before-1280.png) | [After](p153-after-1280.png) |
| Tablet 768 × 1024 | [Before](p153-before-768.png) | [After](p153-after-768.png) |
| Phone 360 × 740 | [Before](p153-before-360.png) | [After](p153-after-360.png) |

The baseline was captured as ACCMGR. Findings: the links to the statutory masters were 15 px targets; the question lived only in memory (no deep link, lost on reload); there was no check of the date or the HSN code before asking; a failed question replaced the answer with an error; the answer did not say which date it was for once the entries changed.

## Hooks and services traced

- **`GET /mdm/statutory/lookup`** (`date`, `hsn`, `nature`, `constitution`): GST rate and TDS section, form and thresholds in force on the date.
- **`GET /mdm/statutory/calendar`**: due dates in the window.
- **`GET /mdm/statutory/migration-report`**: the move from the Income-tax Act, 1961 to the 2025 Act.
- The page only reads; changes go through the common masters and their approvals.

## Changes (`StatutoryPage.jsx`, new `StatutoryPage.css`)

- **Question in the address:** `date`, `hsn`, `nature`, `payee` (replaceState and Back). A reload gives the same answer.
- **Checked on the page** (`checkLookup`): date required and valid; HSN/SAC 4–8 digits. An error summary is focused and links to each field; a server 400 also shows there. The entries stay.
- **Changed entries:** "The entries above have changed: the values below are still for 21-Sep-2025. Press Show to see the new ones." until Show is pressed.
- **Failed question:** the last answer stays, marked as being for its date, with **Try again**; "Values in force on {date}. Fetched at … IST."
- **Today's defaults** resets the question. Show is marked busy while asking. Payee constitution can be chosen.
- **Calendar totals** (due in the window, due soon, passed) and an empty state; a count on the migration report.
- Dates use the app's `formatDate` ("21-Sep-2025"). 44 px targets, the masters nav wraps, full-width actions on phones.

## Acceptance checks (`e2e/statutory-pages.spec.js`, FR-03; `e2e/statutory-p16608.spec.js`)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Deep link, GST boundary | ACCMGR `p153-acc` | on | 21-Sep-2025, HSN 2523 → 28%; 22-Sep-2025 → 18%; address follows; reload keeps it | Pass |
| Untouched draft | ACCMGR | on | Changed date says the answer is for 21-Sep-2025; gone after Show | Pass |
| Negative validation | ACCMGR | on | HSN "25", no date → summary focused, "4 to 8 digits", date named; link focuses `#f-hsn`; value kept | Pass |
| TDS under the 2025 Act | ACCMGR | on | 01-Apr-2026, contractor, individual → Form 131; `payee=INDIVIDUAL` | Pass |
| Offline answer | ACCMGR | on | Failed question → last answer stays for 01-Apr-2026; Try again → 28% | Pass |
| No access | EMP `p153-emp` | on | "You do not have access" | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | Clean; menu link present | Pass |

Conflicting version and duplicate action do not apply: the page sends no changes.

Visual approval: pending.
