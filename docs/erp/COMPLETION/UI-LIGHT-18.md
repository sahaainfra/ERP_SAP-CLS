# Prompt 18 · Finance verification · 16 December 2026

**Open.** Independent visual approval and a green hosted run are outstanding. No reference has been promoted. Do not merge or start Prompt 19.

| Record | Value |
| --- | --- |
| Working branch | `resume/finance-18-20261216-1524` |
| Last source and test commit | `9406bb90c84a4acb4a7868d9214f0e2e5fd6e5e3` |
| Verified starting checkpoint | `checkpoint/ui-light-18-20261216-1518` at `e075bf443c653e72093b31a526825aafc7f41645` |
| Before views and coverage base | `046fb63c262aeb17c8639f4a5df1086f51cfb480` |
| Independent reviewer and approval commit | Pending |

## What changed since the checkpoint

- `4fb92e2d0` added delayed 409 response coverage in `e2e/fin-p638.spec.js` for the existing account guard. Both properties and rules must keep typed values and the reason through Reload. Save stays disabled during the current-version fetch, re-enables on completion and reaches CFO review on retry. The original P639 passed on desktop, tablet and phone. The expanded set passed all nine cases.
- The same commit changed `e2e/fin-screenshots.spec.js` to wait for page requests and font readiness. Background telemetry prevented network idle. Each profile now uses separate test data and filenames. All three tests passed and produced 21 prepared master views.
- `647794ac4` separated HSE test companies and image names for nested 768 px and native tablet runs. See `e2e/hse-helpers.js` and the induction, JSA, observations, P557–558, PPE issue and PPE register specs. The isolated run had 36 passes and six configured skips. No HSE product changes.
- `3c47490e8` made phone selection checkboxes use their existing 44 px footprint in `src/client/modules/fin/masters.css`. The new Posting Rules check in `e2e/pe-p646.spec.js` reproduced a 24 px target before the fix. All five mobile cases passed after it.
- `9406bb90c` fixes the Data Health diagnostic with user authorization. `src/server/modules/fin/index.js` declares the signed variance. `src/server/platform/integrity/registry.js` checks the identifiers and `integrity/index.js` compares the stored difference to counted minus book. Both input amounts remain nonnegative. `tests/integrity.test.js` accepts exact shortages, zero and surpluses and rejects incorrect values of each sign and negative inputs. The earlier check rejected a valid 100,000 − 1,955,000 = −1,855,000 paise. No schema, posting, API, permissions or accounting behavior changed.

## Testing

Results below are distinct runs and overlap. The 28 workflow files were selected from the generated finance inventory. Six other files cover broader page, screenshot and accessibility checks.

| Check | Result |
| --- | --- |
| Finance workflows with SHOTS enabled | 69/69 on each of desktop, tablet and mobile before the final phone and diagnostic corrections. Targeted reruns are listed separately. |
| Page checklist and UI v3 | Desktop 3/3, tablet 3/3, mobile 2 passes and one configured skip. |
| Manual screen capture | One run passed. 49 captures across 47 routes. No approved comparison implied. |
| Cash and Data Health | A mixed run changed from a Data Health failure to 40/41 passing. P723 timed out on the loading state in that repeat and passed unchanged in isolation. Both cash cases and all 12 Data Health cases passed together after the correction. |
| Other hosted failures reproduced as focused runs | Two tablet, three mobile, two desktop Excel/Exit and two mobile Field/MDM cases passed locally. This does not establish the hosted failures were fixed. |
| Focused Node coverage | 46/46 across cash, integrity, DB foundation and i18n. All 15 measured changed files passed the repository gate against the base. 98.6% for the integrity implementation, 100% for both registrations and all 12 locale files. |
| BI volume | Both 100,000-record tests passed on the quiet six-test rerun. |
| Local services | PostgreSQL 17 15/15. MinIO and ClamAV 20/20. No skips in the service reruns. These used disposable localhost containers. MinIO used the cached Bitnami image, while CI builds a pinned upstream version. |
| Final regression | In progress. First 25 checks passed including ESLint, type checks, schema, migration, locale, authorization and secret checks. |
| Full suite and build | Full Node run on `647794ac4`, mobile registry crawl and final build checks pending. The separate production build with the corrections passed the 350/250 KB gzip limits at 226.8/171.7 KB. |

## Responsive and visual evidence

The [prior layout measurements](UI-LIGHT-18-layout.csv) retain all 282 rows for English, Hindi and Telugu at 360 and 820 px. Some Telugu body text falls back to English. The samples do not establish full translation or dialog coverage.

The three light-theme axe sweeps covered all 47 routes at 360, 820 and 1280 px with no reported axe violations, horizontal overflow or undersized phone text inputs. At 360 px the probe counted 51 small controls. Inspection found 39 inside closed menus and 12 Posting Replay inputs with 44 px high clickable labels. A separate inspection found 16 selectable Posting Rules cards with short targets and led to the phone correction above.

The [proposal inventory](UI-LIGHT-18-images.csv) lists 47 routes × 3 themes × 3 widths × 2 projects. Of 846 regenerated proposals, 600 matched checkpoint hashes, 97 earlier hashes changed and 149 missing tablet views were captured. The source checkpoint retains the earlier hashes. The older local image archive was unavailable. Decoding, dimensions and nonblank checks passed for every proposal.

**Official comparison remains red.** The original comparison failed on Chart of Accounts in all three desktop themes. The supplemental pixel comparison found all 423 existing desktop references over the 1% difference limit. All 423 tablet baselines were absent. The mobile project skips this suite because 360 px is exercised inside each project. A separate comparison against the regenerated candidates passed all six theme runs. It checks repeatability only.

**What these images show.** For every proposal, the heading region exactly matches the access refusal on the corresponding Chart of Accounts screenshot. The standard SUPADM identity has no business-page access here. Preserve that boundary. Review shell and permission presentation in the proposal archive and actual page content in the separate internal-role comparisons. The latter can include empty, missing-record and missing-financial-year states. Consult the prepared examples and workflow checks for populated screens.

The light-theme signed-in pairs cover all 47 routes at 1280, 820 and 360 px. Light desktop and tablet were captured before the phone-only CSS change. The 47 final phone views were captured again after it. Of these 141 PNG pairs, 47 matched byte for byte and 94 differed. A changed hash can reflect data or time as well as styling. The refreshed phone UI v3, axe and controls checks passed. The 13 opened group selectors measured at least 44 px in both dimensions. The only visible sub-44 inputs in this probe were covered by 44 px labels.

The three downloadable archives are `Prompt18-finance-comparison.zip` for business pages, `Prompt18-visual-review.zip` for SUPADM proposals and `Prompt18-verification.zip` for supporting results. Extract each gallery before opening `index.html`. Local archives are outside Git and need to be retained separately.

Follow [the visual review procedure](../E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). A second person who owns design or the module must compare the images at 100%, assess every change and record a named approval in GitHub. Resolve unexplained changes before proposing replacements. A candidate hash, a repeat comparison or a previous PR exception does not satisfy this requirement.

## Performance

Three cold Chromium contexts per route, 360 × 740, 150 ms latency, 1.6 Mbps down and 750 kbps up. Cache and service workers were disabled. These are medians in milliseconds from navigation on the quiet account-guard build. Content means a visible data row after the skeleton disappears. First contentful paint is a browser metric and differs from the older shell timing.

| Route | Earlier before content | Earlier busy content | First contentful paint | Skeleton | Content | Worst observed long task |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Category mapping | 3754 | 6758 | 952 | 2443 | 3589 | 58 |
| Chart of accounts | 3324 | 6025 | 952 | 2153 | 3289 | None ≥50 ms |

All six samples completed without HTTP or page errors. The earlier slowdown did not reproduce under quiet conditions. This small sample does not establish an immediate skeleton or guarantee against stalls. No speculative loading or accounting changes were made. The local CI-profile smoke verdict passed all 15 checks. Hosted results remain separate.

## CI and next steps

[Run 49835449623](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49835449623) covers `647794ac4`. At 16:33 UTC, failures included performance smoke and browser shards 1, 4 and 7. Annotations include AI visual mismatches, Support Desk, setup rate limits, tablet cases, Field and MDM. The hosted performance logs and artifacts were inaccessible. No metric or correction can be inferred from the exit code alone. [Run 49843947668](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49843947668) is queued on `9406bb90c`.

Use the [handoff](../../../HANDOFF.md) to restart. Preserve the original snapshots, both inventories, the review archives and the source branch. Resolve remaining failures on this branch, obtain the independent review, record its commit and reviewer here, and rerun the official comparison and required CI. A merge needs separate authorization.
