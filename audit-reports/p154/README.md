# P154 TDS Forms

The registered route is `/admin/master-data/common/tds-forms`, permission `mdm.record.view`, flag `ff.mdm.p16608`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). Dated master: the forms in force on a date (the Income-tax Act, 1961 forms until 31-Mar-2026, the 2025 Act forms from 01-Apr-2026). Edited with `mdm.tax.edit` (ACCMGR) through approval.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p154-before-1280.png) | [After](p154-after-1280.png) |
| Tablet 768 × 1024 | [Before](p154-before-768.png) | [After](p154-after-768.png) |
| Phone 360 × 740 | [Before](p154-before-360.png) | [After](p154-after-360.png) |

The baseline is the page before P144 (`e907b4bf`), captured as ACCMGR.

## Hooks and services traced

- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status`, the master's filter key, `limit` up to 200 and `offset`; returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:** `POST /mdm/common/:m`, `PUT /mdm/common/:m/:id` (direct, or a proposal for statutory masters, keyed) and `POST .../retire`.

## Shared changes (`CommonMasterPage.jsx`/`.css`, one reviewed diff)

The register already had the P144 and P145–P150 work: filters, page and open row in the address, totals with a Filters entry, an export that matches the total, the last rows kept with **Try again** after a failed read, and 44 px targets. This round adds:

- **Filters that were refused:** the server list parser (`parseCommonList`) refused the filter keys `purpose` (TDS forms), `periodKind` (statutory calendar), `codeKind` (Labour Code rules) and `wageClass` (pay components) with a 400. On those pages, choosing a filter left the earlier rows on screen with "Could not refresh". The parser now accepts every key a master declares; unknown keys are still refused (`tests/mdm.test.js`).
- **Pager:** the "Page N of M" text is a 20 px line aligned with the buttons (it was stretched to 80 px by the global pager rule).
- **Effective-date banner:** now says what is kept: "...keeps the value (rate, section, form or due date) it had" (English and Hindi).

## Acceptance checks (`e2e/statutory-pages.spec.js`, FR-04)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Date boundary | PROCMGR `p154-proc` | on | `asOf=2026-03-31` and `2026-04-01`: total, "In force on" and each row's form = server | Pass |
| Purpose filter (was refused with a 400) | PROCMGR | on | `filter=<purpose>` in the address; total and rows = server `purpose=` answer; every row has that purpose | Pass |
| Restricted role | PROCMGR | on | No **New** | Pass |
| Three sizes, menu entry and direct link | PROCMGR | on | Clean; menu link present | Pass |

Visual approval: pending.
