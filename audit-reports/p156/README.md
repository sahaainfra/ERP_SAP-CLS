# P156 Labour Code Rules

The registered route is `/admin/master-data/common/labour-rules`, permission `mdm.record.view`, flag `ff.mdm.p16608`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). A dated master: the rules of the four Labour Codes (in force from 21-Nov-2025) per state or CENTRAL. Edited with `mdm.tax.edit` (ACCMGR) through approval; PROCMGR is a read-only checker.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p156-before-1280.png) | [After](p156-after-1280.png) |
| Tablet 768 × 1024 | [Before](p156-before-768.png) | [After](p156-after-768.png) |
| Phone 360 × 740 | [Before](p156-before-360.png) | [After](p156-after-360.png) |

The baseline was captured as ACCMGR at `66837834`. Findings: no target under 44 px inside the page, no overflow, axe clean. The shell's breadcrumb and "Add to favourites" are outside the page. Choosing the Code filter returned a 400 before PR #94.

## Hooks and services traced

- `usePageTitle`, `useQuery` (`["mdm", "common", code, params]`) and `useQueryClient` in `CommonMasterPage.jsx`.
- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status`, the master's filter key, `limit` up to 200 and `offset`; returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:** `POST`/`PUT /mdm/common/:m[/:id]` are proposals from a date, approved by a second accounts manager and the CFO (`mdm.tax.edit`).

## Shared changes

No change to `CommonMasterPage.jsx` in this round. The register already had the P144–P155 work: filters, page and open row in the address; totals with a Filters entry and "In force on"; an export that matches the total; the last rows kept with **Try again** after a failed read; 44 px targets; and the effective-date banner. The server fix of PR #94 (`parseCommonList` accepting `codeKind` and `wageClass`) is what makes this page's filter work. Before it, choosing a filter was refused with a 400.

## Acceptance checks (`e2e/item-lookup-pages.spec.js`, FR-01)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Code filter in the address, totals and export | ACCMGR `p156-acc` | on | `?filter=WAGES`; total and rows = server `codeKind=WAGES`; Filters names the Code on Wages; no "Could not refresh"; CSV total + 1 lines | Pass |
| Date boundary | ACCMGR | on | 20-Nov-2025 and 21-Nov-2025: total = server for each day; "In force on" says the day; `asOf` in the address | Pass |
| Restricted role | PROCMGR `p156-proc` | on | Rows shown, no **New** | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | No overflow, targets ≥ 44 px, axe clean; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
