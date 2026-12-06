# P152 Lookup Lists

The registered route is `/admin/master-data/common/lookups`, permission `mdm.record.view`, flag `ff.mdm.p0602`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared), with two registers: the lists and their values (keys prefixed `lookups.`). Edited with `mdm.lookup.edit` (SYSADM); ACCMGR and PROCMGR read.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p152-before-1280.png) | [After](p152-after-1280.png) |
| Tablet 768 × 1024 | [Before](p152-before-768.png) | [After](p152-after-768.png) |
| Phone 360 × 740 | [Before](p152-before-360.png) | [After](p152-after-360.png) |

The baseline is the page before P144 (`e907b4bf`), captured as ACCMGR. After P145–P150 the second register keeps its own filter and open row in the address.

## Hooks and services traced

- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status`, the master's filter key, `limit` up to 200 and `offset`; returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:** `POST /mdm/common/:m`, `PUT /mdm/common/:m/:id` (direct, or a proposal for statutory masters, keyed) and `POST .../retire`.

## Shared changes (`CommonMasterPage.jsx`/`.css`, one reviewed diff)

The register already had the P144 and P145–P150 work: filters, page and open row in the address, totals with a Filters entry, an export that matches the total, the last rows kept with **Try again** after a failed read, and 44 px targets. This round adds:

- **Filters that were refused:** the server list parser (`parseCommonList`) refused the filter keys `purpose` (TDS forms), `periodKind` (statutory calendar), `codeKind` (Labour Code rules) and `wageClass` (pay components) with a 400. On those pages, choosing a filter left the earlier rows on screen with "Could not refresh". The parser now accepts every key a master declares; unknown keys are still refused (`tests/mdm.test.js`).
- **Pager:** the "Page N of M" text is a 20 px line aligned with the buttons (it was stretched to 80 px by the global pager rule).
- **Effective-date banner:** now says what is kept: "...keeps the value (rate, section, form or due date) it had" (English and Hindi).

## Acceptance checks (`e2e/statutory-pages.spec.js`, FR-02)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| List in the address, totals | ACCMGR `p152-acc` | on | `?lookups.filter=WEATHER`; list and value totals = server; rows = total | Pass |
| Restricted role | ACCMGR | on | No **New**; a value opens read-only, `lookups.row` in the address; Back closes it and keeps the filter | Pass |
| Export | ACCMGR | on | CSV has total + 1 lines | Pass |
| Steward | SYSADM `p152-sys` | on | **New** shown and "Open the Lookup List Manager" link | Pass |
| No access | EMP `p152-emp` | on | "You do not have access" | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | Clean; menu link present | Pass |

Visual approval: pending.
