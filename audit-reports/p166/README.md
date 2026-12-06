# P166 Rate Analyses

The registered route is `/admin/rate-analyses`, permission `mdm.analyse.view`, flag `ff.mdm.p0606`, W05 / M-MDM. The floorplan is List report: the register of analysed unit rates, one row per version. The source is `RateAnalysesPage.jsx`.

Roles:
- **Master steward:** the estimator (EST) creates, edits and submits analyses.
- **Checker:** the director (DIR) releases them, and reads and exports.
- **Other readers:** the quantity surveyor, project controls, PM and commercial manager read and export.
- **No access:** a site engineer (SE).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p166-before-1280.png) | [After](p166-after-1280.png) |
| Tablet 768 × 1024 | [Before](p166-before-768.png) | [After](p166-after-768.png) |
| Phone 360 × 740 | [Before](p166-before-360.png) | [After](p166-after-360.png) |

The baseline was captured as EST at `715413fd` with three synthetic analyses: one released and amended, a Maharashtra draft, and Delhi brickwork in approval. No overflow and no axe finding. Findings:

- **Small targets:** New analysis, Export CSV and the Rate change impact link were 20 to 28 px; the analysis links were 17 px (24 px on a phone).
- **Address:** the filters and the page were not in it. After a filter the address stayed `/admin/rate-analyses`, so a reload or a shared link lost them, and so did Back when the browser could not restore the page from its cache.
- **No totals:** no count of what matches, no range shown, no summary of the filters.
- **Export:** gave no progress, and a failure was said only as one line.
- **Failed refresh:** replaced the rows with an error.
- **Empty filtered result:** said "No rate analysis yet", as for an empty register.
- **Phone:** the four filters always took the first screen.

## Hooks and services traced

- **Page state:** `usePageTitle`, `useQuery` (`["mdm", "rates", "analyses", filters, page]`).
- **`GET /mdm/analyses`** (`parseAnalysisList`):
  - parameters: `q` (≤ 60), `status`, `scope`, `workItemId`, `projectId`, `current`, `limit` ≤ 200, `offset`;
  - returns `{rows, total, canCreate, canExport, templates}`;
  - reach: limited to the projects the person sees (`scopeSql`);
  - order: number, then version, newest first.
- **`GET /mdm/analyses/export`** (`mdm.analyse.export`, rate `export`, audited):
  - takes the same filters and returns every matching row, with direct cost, unit rate with GST, from and to;
  - the server writes the audit row with the row count and the filters.
- **Actions:** New goes to `/admin/rate-analyses/analysis?new=1[&template=]`. A row opens `/admin/rate-analyses/analysis?id=`. The Impact link is unchanged.

## Changes (no server change, no role or business effect)

- **Address:** `q`, `status`, `scope`, `versions=all` and `page`, with Back. A value the server would refuse is dropped. A page past the end shows the last page there is.
- **Totals:** matching analyses, the range shown, and the filters said; the time of reading.
- **Export:**
  - still the server's export, so it has every matching row, the same columns and its audit;
  - the button shows how many rows, shows progress, and is disabled when nothing matches;
  - a lost answer is said, and nothing is downloaded.
- **Stale:** a failed refresh keeps the rows, says when they were read, and offers **Try again**.
- **Nothing matching:** said, with **Clear filters**.
- **Phone:** the filters fold into a sheet whose heading says what is filtered. The rows stay labelled cards.
- **Targets:** all 44 px.
- **Text:** in en, hi and te (`rap.*`).

The page stays an Exception in `UI_V3_PAGE_AUDIT.md`. Moving it onto `ListReport` needs a list endpoint with the paging contract (166.6).

Module invariant: edition and effective dates (from, and to where a version ended), version references (`RA-…/vN`), and region or project provenance are shown and exported unchanged.

Not done, for the module owner: CPWD PDF extraction. A schedule of rates is already pasted or imported (P165 and the import "Schedule of rates"), so this route did not confirm the capability absent. There is also no "in force on" filter, because the server has none.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-06)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Direct link, page bounds | EST `p166…-est` | on | `?status=DRAFT&page=2` → total, rows and first row as the API; Shown 51–52; summary "Draft · Every scope · Latest only" | Pass |
| Back from a record | EST | on | Open RA-00001/v2 → Back → `status=DRAFT&page=2`, the same rows | Pass |
| Every version | EST | on | `versions=all` → total as the API with no `current` | Pass |
| Search, dates, export scope | EST | on | "Maharashtra" → 1 row from 01-Apr-2026; CSV = header + 1 row, no other analysis | Pass |
| Reload | EST | on | Search and versions kept | Pass |
| Empty result | EST | on | Nothing matches → said; Clear → plain address, total as the API | Pass |
| Stale data | EST | on | Refresh refused → banner, rows kept; Try again → current answer | Pass |
| Export failure | EST | on | Answer lost → "did not arrive"; nothing downloaded | Pass |
| Page past the end | EST | on | `?page=9` → `page=2`, Shown 51–53 | Pass |
| Phone sheet | EST | on | 360 px: filters folded, heading says "In approval"; opens on tap | Pass |
| Checker | DIR `p166…-dir` | on | Reads and exports; no New | Pass |
| Restricted role | SE `p166…-se` | on | No access: names `mdm.analyse.view`; no rows | Pass |
| Three sizes, menu entry | EST | on | No overflow, 44 px targets, no axe violation at 1280, 768 and 360; menu link present | Pass |

The existing checks of this route still pass on desktop and mobile:
- `e2e/rate-analysis.spec.js` (FR-01…FR-05)
- `e2e/rate-analysis-screenshots.spec.js`
- `e2e/pack19-ra-calc.spec.js`
- `tests/rate-analysis.test.js` and `tests/mdm.test.js`

The visual baseline of `/admin/rate-analyses` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM, which does not hold `mdm.analyse.view`. The old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage (Telugu kept at 100 % of `rap.*`) pass;
- the design-literal ratchet, the page audit, E2E isolation and the secret scan pass.

Visual approval: pending.
