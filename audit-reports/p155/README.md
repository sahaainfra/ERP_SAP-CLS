# P155 Statutory Calendar

The registered route is `/admin/master-data/common/statutory-calendar`, permission `mdm.record.view`, flag `ff.mdm.p16608`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). Dated master of due dates (GSTR-1, GSTR-3B, TDS deposit and statements). Edited with `mdm.tax.edit` (ACCMGR) through approval by a second accounts manager and the CFO.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p155-before-1280.png) | [After](p155-after-1280.png) |
| Tablet 768 × 1024 | [Before](p155-before-768.png) | [After](p155-after-768.png) |
| Phone 360 × 740 | [Before](p155-before-360.png) | [After](p155-after-360.png) |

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

## Acceptance checks (`e2e/statutory-pages.spec.js`, FR-05)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Period in the address (was refused with a 400), totals and export | ACCMGR `p155-acc` | on | `?filter=QUARTER`; total = server `periodKind=QUARTER`; CSV total + 1 lines; banner names "due date" | Pass |
| Negative validation | ACCMGR | on | GSTR-3B due day 22 without a justification → "10 characters"; value kept | Pass |
| Change from a later date | ACCMGR | on | From today + 5 → "Sent for approval"; under Waiting for approval, Filters says so; In force still shows the 20th | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | Clean; menu link present | Pass |

Visual approval: pending.
