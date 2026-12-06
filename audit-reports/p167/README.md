# P167 Rate Analysis

The registered route is `/admin/rate-analyses/analysis`, permission `mdm.analyse.view`, flag `ff.mdm.p0606`. The floorplan is Form (the analysis in change mode) with its object view. The source is `RateAnalysisPage.jsx`.

Roles: the estimator (EST) makes and changes analyses; the director (DIR) checks and releases, reading without Change; QS, project controls, PM and the commercial manager read; a site engineer (SE) has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p167-before-1280.png) | [After](p167-after-1280.png) |
| Tablet 768 × 1024 | [Before](p167-before-768.png) | [After](p167-after-768.png) |
| Phone 360 × 740 | [Before](p167-before-360.png) | [After](p167-after-360.png) |

The object view after the change is in `p167-object-*.png`.

The baseline was captured as EST with a synthetic M25 draft in change mode. No overflow and no axe finding. Findings:
- **Small targets:** 9 controls under 44 px at 1280 and 768 (28 px buttons, line Remove, Cancel).
- **Validation:** only the server checked; its message was one line with no link to the field or line.
- **Drafts:** an unsaved form was lost on a reload; Cancel threw edits away without asking.
- **Lost answer / conflict:** a save sent again could create twice; someone else's change was a bare error.
- **Address:** the open tab was not in it. Delete and Amend did not ask first.

## Hooks and services traced

- `useQuery` `["mdm","rates","analysis",id]`, `useMutation` through `rates.create/update/recalculate/submit/withdraw/cancel/amend` (`api.js`), each now sent with an idempotency key per body (`keyMaker`).
- `POST /mdm/analyses`, `PUT /mdm/analyses/:id` (`rowVersion`, 409 `VERSION_CONFLICT`), `POST …/submit|withdraw|cancel|amend` (reason), `DELETE …` (draft only). Workflow release through `/workflow/tasks/:id/act` (DIR).

## Changes (no server change, no role or business effect)

- `checkAnalysis` checks on the page: work item; project when not STANDARD; region 2–3 letters; basis above zero with 3 decimals; unit; date; at least one line; per line description, unit, quantity, wastage %, rate (4 decimals, needed when no item); add-ons ≤ 100 %. An error summary links to each field and line (`f-lines-N-qty`); entries are kept.
- Unsaved changes are kept in this browser and offered back (Resume / Start again); an untouched form keeps nothing.
- A lost answer is said and sent again with the same key (saved once); someone else's change is said with **Load theirs**.
- Cancel, Delete and Amend ask first; Amend and Cancel need a reason of 5 characters, focused when missing.
- The tab is in the address. All targets 44 px. Text in en, hi and te (`rap.*`).

Module invariant: edition and effective dates, aliases, imported row identity and resource rate provenance are kept unchanged: no server change, no change to what is stored or exported.

Not done, for the module owner: CPWD PDF extraction. Schedules of rates are already pasted or imported (P165 and the import "Schedule of rates"), so this route did not confirm the capability absent.

## Acceptance checks (`e2e/item-rate-pages.spec.js`, FR-07)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Template untouched | EST | on | New from the M25 template, nothing typed → nothing kept | Pass |
| Negative validation | EST | on | Empty work item, bad region, quantity −1, rate "abc" → summary links focus each field and line; entries kept | Pass |
| Kept draft | EST | on | Reload → Resume brings the edits back | Pass |
| Valid save | EST | on | Saved; analysis as the API | Pass |
| Lost answer | EST | on | Answer cut → said; sent again → one save, rowVersion +1 | Pass |
| Conflict | EST | on | Changed elsewhere → said; Load theirs | Pass |
| Cancel / Delete asked | EST | on | Keep editing / Keep it leave everything | Pass |
| Tab in address, amend reason | EST | on | `tab=` kept on reload; Amend without reason → focused; with reason → version 2 draft | Pass |
| Checker | DIR | on | Reads; no Change or Delete | Pass |
| Restricted role | SE | on | No access, names `mdm.analyse.view` | Pass |
| Three sizes, menu | EST | on | No overflow, 44 px, no axe violation at 1280, 768, 360; menu link present | Pass |

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation and the secret scan pass;
- unit tests `rate-analysis`, `mdm`, `partners`, `design-literals` and the i18n tests: 37 of 37 pass.

The visual baseline of `/admin/rate-analyses/analysis` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Existing checks still pass on desktop and mobile: `rate-analysis.spec.js`, `rate-analysis-screenshots.spec.js`, `pack19-ra-calc.spec.js`, `item-rate-pages.spec.js` (FR-01…FR-08).

Visual approval: pending.
