# P151 Payment & Delivery Terms

The registered route is `/admin/master-data/common/payment-terms`, permission `mdm.record.view`, flag `ff.mdm.p0602`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). Edited with `mdm.finance.edit` (ACCMGR); PROCMGR is a read-only checker.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p151-before-1280.png) | [After](p151-after-1280.png) |
| Tablet 768 × 1024 | [Before](p151-before-768.png) | [After](p151-after-768.png) |
| Phone 360 × 740 | [Before](p151-before-360.png) | [After](p151-after-360.png) |

The baseline is the page before P144 (`e907b4bf`), captured as ACCMGR: Open buttons 28 px, import link 15 px, filters only in memory. After P144 the page was clean at all three sizes (no target under 44 px, axe clean).

## Hooks and services traced

- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status`, the master's filter key, `limit` up to 200 and `offset`; returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:** `POST /mdm/common/:m`, `PUT /mdm/common/:m/:id` (direct, or a proposal for statutory masters, keyed) and `POST .../retire`.

## Shared changes (`CommonMasterPage.jsx`/`.css`, one reviewed diff)

The register already had the P144 and P145–P150 work: filters, page and open row in the address, totals with a Filters entry, an export that matches the total, the last rows kept with **Try again** after a failed read, and 44 px targets. This round adds:

- **Filters that were refused:** the server list parser (`parseCommonList`) refused the filter keys `purpose` (TDS forms), `periodKind` (statutory calendar), `codeKind` (Labour Code rules) and `wageClass` (pay components) with a 400. On those pages, choosing a filter left the earlier rows on screen with "Could not refresh". The parser now accepts every key a master declares; unknown keys are still refused (`tests/mdm.test.js`).
- **Pager:** the "Page N of M" text is a 20 px line aligned with the buttons (it was stretched to 80 px by the global pager rule).
- **Effective-date banner:** now says what is kept: "...keeps the value (rate, section, form or due date) it had" (English and Hindi).

## Acceptance checks (`e2e/statutory-pages.spec.js`, FR-01)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Kind in the address, totals and export | ACCMGR `p151-acc` | on | `?filter=PAYMENT` selects Payment term; total = server `termKind=PAYMENT` total; Filters says "Kind: Payment term"; CSV has total + 1 lines | Pass |
| Negative validation, kept values | ACCMGR | on | Credit days "forty-five" and milestones that are not a list → summary focused, both named, description kept | Pass |
| New term | ACCMGR | on | Corrected → "Saved."; total + 1 | Pass |
| Restricted role | PROCMGR `p151-proc` | on | Finds the term, no **New**, record read-only | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | No overflow, targets ≥ 44 px, axe clean; menu link present | Pass |

Visual approval: pending.

## For the module owner

- Milestones are typed as JSON. A row editor (label, %, days) would avoid the format error entirely.
