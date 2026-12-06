# P168 Rate Change Impact

The registered route is `/admin/rate-analyses/impact`, permission `mdm.analyse.view`, flag `ff.mdm.p0606`. The floorplan is Form (the question) with its answer. The source is `RateImpactPage.jsx`.

Roles: EST, DIR, QS, project controls, PM and the commercial manager ask and export; SE has no access. Nothing is saved by this page.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p168-before-1280.png) | [After](p168-after-1280.png) |
| Tablet 768 × 1024 | [Before](p168-before-768.png) | [After](p168-after-768.png) |
| Phone 360 × 740 | [Before](p168-before-360.png) | [After](p168-after-360.png) |

The baseline was captured as EST asking for cement at ₹ 7,800. No overflow and no axe finding. Findings:
- **Small targets:** 6 controls under 44 px at 1280 and 768 (28 px buttons).
- **Validation:** a negative or non-numeric rate, or a state such as "M1", went to the server; no summary, no link.
- **Address:** the question was not in it; a reload or Back from an analysis lost the answer.
- **Failure:** a lost answer was a bare error with no Try again; no progress while working.
- **Export:** English-only headers, raw status codes. Hardcoded English throughout.

## Hooks and services traced

- `useQuery` `["mdm","rates","impact",run]` → `rates.impact` → `GET /mdm/analyses/impact?itemId&newRate&region` (`parseImpact`, `mdm.analyse.view`, project scope). Every current analysis using the item is recomputed through the engine; nothing is written.
- `ItemSelector` for the resource; `downloadCsv`/`toCsv` for the export (rows as shown).

## Changes (no server change, no role or business effect)

- `checkImpact`: a resource, a rate above zero with up to 4 decimals (or empty for the library rate), a state of 2–3 letters (or empty). Error summary with links; entries kept; nothing asked while wrong.
- The question (`item`, `rate`, `state`) is in the address: reload, a shared link and Back from an analysis show the same answer.
- The question and the time it was worked out are said; with no rate, "the library rate in force on <today>".
- Progress on the button; a lost answer said with **Try again**; an item no analysis uses said as such, without Export.
- The CSV holds exactly the rows shown, with translated headers and statuses. 44 px targets. Text in en and hi (`rateImpact.*`).

Module invariant: edition and effective dates, aliases, imported row identity and resource rate provenance are kept unchanged: no server change, no change to what is stored or exported.

Not done, for the module owner: CPWD PDF extraction. Schedules of rates are already pasted or imported (P165 and the import "Schedule of rates"), so this route did not confirm the capability absent.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-08)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Negative validation | EST | on | No resource, rate −5, state M1 → 3 links, focus moves; rate kept; address unchanged. Rate "abc" → said | Pass |
| Server match | EST | on | Cement at 8000, MH → rows, count and total as `GET /mdm/analyses/impact` (2 analyses) | Pass |
| Export | EST | on | CSV = header + the 2 rows shown; Delhi absent | Pass |
| Reload, Back | EST | on | Reload keeps question and answer; open an analysis → Back → same answer | Pass |
| Library rate | EST | on | No rate, every state → "library rate in force on"; 3 rows | Pass |
| Empty | EST | on | An item no analysis uses → said; no Export | Pass |
| Failure | EST | on | Answer cut → "No answer arrived", entries kept; Try again → rows | Pass |
| Checker | DIR | on | Same answer from a link | Pass |
| Restricted role | SE | on | No access | Pass |
| Three sizes, menu | EST | on | No overflow, 44 px, no axe violation; menu link present | Pass |

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation and the secret scan pass;
- unit tests `rate-analysis`, `mdm`, `partners`, `design-literals` and the i18n tests: 37 of 37 pass.

The visual baseline of `/admin/rate-analyses/impact` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Visual approval: pending.
