# P157 Pay Components

The registered route is `/admin/master-data/common/pay-components`, permission `mdm.record.view`, flag `ff.mdm.p16608`. The floorplan is Report. The source is `CommonMasterPage.jsx` (shared). A dated master: the pay components and their class under the Code on Wages (wages, excluded and counted for the 50 % rule, not remuneration). Edited with `mdm.tax.edit` (ACCMGR) through approval.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p157-before-1280.png) | [After](p157-after-1280.png) |
| Tablet 768 × 1024 | [Before](p157-before-768.png) | [After](p157-after-768.png) |
| Phone 360 × 740 | [Before](p157-before-360.png) | [After](p157-after-360.png) |

The baseline was captured as ACCMGR at `66837834`. Findings: no target under 44 px inside the page, no overflow, axe clean. Choosing the class filter returned a 400 before PR #94.

## Hooks and services traced

- `usePageTitle`, `useQuery` (`["mdm", "common", code, params]`) and `useQueryClient` in `CommonMasterPage.jsx`.
- **`GET /mdm/common/:m`** (`parseCommonList`): `q`, `asOf`, `status`, the master's filter key, `limit` up to 200 and `offset`; returns `{rows, total, asOf, canEdit, approval, dated}`.
- **`GET /mdm/common/:m/:id`:** a row with its history and change requests.
- **Changes:** `POST`/`PUT /mdm/common/:m[/:id]` are proposals from a date, approved by a second accounts manager and the CFO (`mdm.tax.edit`).

## Shared changes

No change to `CommonMasterPage.jsx` in this round. The register already had the P144–P155 work: filters, page and open row in the address; totals with a Filters entry and "In force on"; an export that matches the total; the last rows kept with **Try again** after a failed read; 44 px targets; and the effective-date banner. The server fix of PR #94 (`parseCommonList` accepting `codeKind` and `wageClass`) is what makes this page's filter work. Before it, choosing a filter was refused with a 400.

## Acceptance checks (`e2e/item-lookup-pages.spec.js`, FR-02)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Class filter in the address, totals and export | ACCMGR `p157-acc` | on | `?filter=EXCLUDED`; total, rows and each code = server `wageClass=EXCLUDED`; Filters says "Excluded"; CSV total + 1 lines | Pass |
| Empty result | ACCMGR | on | `?q=ZZNOTHING` → total 0, no rows; **Clear filters** → the full total | Pass |
| Restricted roles | PROCMGR `p157-proc`; EMP `p157-emp` | on | No **New**; "You do not have access" | Pass |
| Three sizes, menu entry and direct link | ACCMGR | on | Clean; menu link present | Pass |

Visual approval: approved by the page owner on 2026-12-06.
