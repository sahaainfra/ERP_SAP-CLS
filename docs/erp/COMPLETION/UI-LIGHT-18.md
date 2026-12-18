# Prompt 18 · Finance verification · 16 December 2026

**Source merged. Verification remains open.** No reference has been promoted.

## Post-merge verification · 16 December 2026

[PR #170](https://github.com/sahaainfra/ERP_SAP-CLS/pull/170) merged at `73fabd4e8b0045f4cb3259edfffebea69341a587` under the user's one-time exception for checks and independent visual approval. The fetched main tree matched `8b005f2cc2b93d0d7bef7a0eda07ca77693ac1a6` exactly. No PNGs changed on main. The original checkpoint and [draft PR #169](https://github.com/sahaainfra/ERP_SAP-CLS/pull/169) are preserved. The visual reviewer and approval remain outstanding.

The [working branch run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49861321982) passed performance smoke. Check the separate [main run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49863040755) for its final results. Dependency review reported the feature unavailable on both PRs. The review PR's first unit shard and aggregate check failed. GitHub denied access to the unit log, so the hosted assertion is unknown.

Local coverage shard 1 of 4 on the original source ran 719 tests with 714 passes, 4 service skips and one failure at `tests/tst-catalogue.test.js:33`. Only 3,459 of 3,847 tests were mapped to a project part. Five new tests lacked their part and requirement references. The fix on `fix/finance-18-test-catalogue-20261216` at `430606b9d8c6fc1a68cba78113946e9c55b11abb` labels `tests/cls-setup.test.js` with Part 02.07 FR-03 and `tests/perf-smoke-verdict.test.js` with Part 30.06 FR-01 and FR-02. No assertions, thresholds, runtime code or images changed. The scanner now maps 3,464 of 3,847 tests, above the unchanged 90% gate. All nine tests in those files and the catalogue suite passed normally and under coverage. The two runs overlap.

Fetch the follow-up branch and run `ERP_TEST_TIME_FACTOR=3 ERP_TEST_SHARD=1/4 node scripts/test_coverage.mjs` for a complete shard rerun. Confirm the remaining GitHub results, resolve D-840, and obtain the independent review. The one-time merge exception is spent. Keep the follow-up separate pending review. Do not start Prompt 19.

## Pre-merge source record

| Record | Value |
| --- | --- |
| Working branch | `resume/finance-18-20261216-1524` |
| Finance diagnostic | `9406bb90c84a4acb4a7868d9214f0e2e5fd6e5e3` |
| Latest test source | `d5c90e371961f06298a537f2002bb083ff43e05d` |
| Application source | `b78e2ac86dac1c71cd16a3e76e0ddb46ce599177` |
| Workers Register test | `c0af975c94ff67205f71b145629c5e3e68426043` |
| Verified starting checkpoint | `checkpoint/ui-light-18-20261216-1518` at `e075bf443c653e72093b31a526825aafc7f41645` |
| Before views and coverage base | `046fb63c262aeb17c8639f4a5df1086f51cfb480` |
| Independent reviewer and approval commit | Pending |

## Follow-up on the verification tools and independent review

The working branch retained the application and stored baselines from `62142805b31018226b59b0ee5d5859a5ff52d916`. The follow-up implementation is `9b2bf85d18da4f4bbc7759d57f2df3a7cd6f74e8`.

- In `scripts/load_test.mjs`, every fourth month-end operation posts a bill. Counting that post as a report index had skipped the fourth report on every cycle. The new rotation counts reads separately. The first local run with the corrected rotation exposed 771 Daily Attendance HTTP 400 responses and navigation p95 of 311.67 ms above 300 ms. This observation does not identify the cause of the earlier GitHub failure.
- The Node warm-up and request paths and `perf/k6/models.js` now use the existing `filter[workDate]` query. `scripts/perf_verdict.mjs` rejects Node smoke reports missing samples for any of the four month-end reads. It also reports failed journeys on GitHub. No SLO, workload or posting cadence changed.
- In `e2e/cls-page-helpers.js` an expected-success request by the synthetic setup user can wait for up to two HTTP 429 responses with a valid 1–60 second Retry-After. It reuses the same request and key. Negative tests and ordinary business users receive the first response. No server rate limits changed.
- `tests/cls-setup.test.js` and `tests/perf-smoke-verdict.test.js` cover missing and zero samples, failed measurements, GitHub output, retry bounds, key reuse and immediate failure for other actions. These five tests are included in the 29 below.

| Local Node smoke | Passed | Daily Attendance p95 | Navigation p95 | Request errors |
| --- | ---: | ---: | ---: | ---: |
| 1 | 16/16 | 12.81 ms | 35.70 ms | 0 |
| 2 | 16/16 | 27.82 ms | 75.92 ms | 0 |
| 3 | 16/16 | 18.96 ms | 53.57 ms | 0 |

Run `node scripts/load_test.mjs --profile smoke --environment ci` on a disposable installation, then `node scripts/perf_verdict.mjs reports/load-smoke.json`. These are local smoke measurements. No k6 staging run or long soak was performed. The environment lacked k6 and an authorized seeded staging target. The k6 script passed Node syntax checking.

In `e2e/field.spec.js` at `d5c90e371961f06298a537f2002bb083ff43e05d`, the photo test waits for page requests to finish and the input to attach, then confirms the browser went offline before selecting the file. The earlier 30 s mobile timeout while setting the file reproduced locally in a mixed run. An instrumented repeat passed. The new readiness checks preserve the timeout, offline error, retry, result and late-response assertions. Confirm the timing fix on hosted runners.

The production build, installable app check, 226.8 KB gzip initial bundle, secret scan and 26 regression gates passed. All 29 targeted Node checks, 10 desktop business-development tests, three desktop administration tests and 24 mobile finance and Data Health tests passed. The combined mobile rerun passed all three affected cases. All 12 P057 scanner checks passed across the three profiles. These counts overlap.

For the targeted suite use `ERP_TEST_TIME_FACTOR=3 node --test --test-concurrency=1 tests/{cls-setup,perf-smoke-verdict,tst-perf,tst-perf-fixes,security-api}.test.js` in Bash. The regression command was `COVERAGE_BASE=046fb63c262aeb17c8639f4a5df1086f51cfb480 ERP_TEST_TIME_FACTOR=3 npm run erp:regression -- --skip-e2e --skip unit-api`. Standalone browser checks used `bd-pages` and `adm-p744` on desktop, `fin-p638`, `pe-p646`, `cash-p2306` and `data-health` on mobile, plus the affected mobile scenarios in `field`, `mdm` and `bill-qty-p616`. The larger historical suite below retains its original commit and scope.

### Review packet

[Draft PR #169](https://github.com/sahaainfra/ERP_SAP-CLS/pull/169) targets the working branch. The separate proposal branch `review/finance-18-20261216` was verified at `bb631b8ebfbaed2c88566746d6b25140c11e3f84`. Only the PNG proposal commit `0e84626c7a5dce9ef9d9956d6164456d910bc8ed` contains proposed baseline changes. The PR also provides synthetic signed-in comparisons and a [file index with reasons and hashes](https://github.com/sahaainfra/ERP_SAP-CLS/blob/bb631b8ebfbaed2c88566746d6b25140c11e3f84/docs/erp/REVIEW/finance-18/images.csv). All 1,692 PNGs match the recorded hashes. The published PR description was checked for all 846 proposed filenames. A fresh comparison against the PR files passed all 72 samples for Chart of Accounts, Trial Balance, Posting Rules and Category Mapping in both projects, three widths and three themes. The official stored comparison on the working branch remains red.

Independent visual review is pending. Follow the [review procedure](../E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot) and retain the approvals against the reviewed SHA. No promoted baselines or release authorization. [PR CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175) failed [dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175/job/153640208300). GitHub reported the feature unavailable and returned HTTP 403 on the comparison API. An administrator needs to check [Dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis), allow indexing and rerun the check (D-840). Full working-branch CI remains unverified.

## What changed since the checkpoint

- `4fb92e2d0` added delayed 409 response coverage in `e2e/fin-p638.spec.js` for the existing account guard. Both properties and rules must keep typed values and the reason through Reload. Save stays disabled during the current-version fetch, re-enables on completion and reaches CFO review on retry. The original P639 passed on desktop, tablet and phone. The expanded set passed all nine cases.
- The same commit changed `e2e/fin-screenshots.spec.js` to wait for page requests and font readiness. Background telemetry prevented network idle. Each profile now uses separate test data and filenames. All three tests passed and produced 21 prepared master views.
- `647794ac4` separated HSE test companies and image names for nested 768 px and native tablet runs. See `e2e/hse-helpers.js` and the induction, JSA, observations, P557–558, PPE issue and PPE register specs. The isolated run had 36 passes and six configured skips. No HSE product changes.
- `3c47490e8` made phone selection checkboxes use their existing 44 px footprint in `src/client/modules/fin/masters.css`. The new Posting Rules check in `e2e/pe-p646.spec.js` reproduced a 24 px target before the fix. All five mobile cases passed after it.
- `9406bb90c` fixes the Data Health diagnostic with user authorization. `src/server/modules/fin/index.js` declares the signed variance. `src/server/platform/integrity/registry.js` checks the identifiers and `integrity/index.js` compares the stored difference to counted minus book. Both input amounts remain nonnegative. `tests/integrity.test.js` accepts exact shortages, zero and surpluses and rejects incorrect values of each sign and negative inputs. The earlier check rejected a valid 100,000 − 1,955,000 = −1,855,000 paise. No schema, posting, API, permissions or accounting behavior changed.
- `c0af975c9` corrects the stale Workers Register check in `e2e/labour-pages.spec.js`. The shared filtered state now says “No results for these filters”. The older broad search for “match” failed on the hosted and local tablet runs. The test now checks the exact heading, clears the search through the visible action and verifies that all five workers return.
- `b78e2ac86` restores the 44 px minimum for invoice queue buttons in `src/client/modules/bill/mb.css`. The phone toolbar had reduced the All button to 43.546875 px. In `e2e/adm-p751.spec.js`, `adm-p753.spec.js`, `bi-p722.spec.js`, `close-p701.spec.js` and `close-p705.spec.js`, use the existing phone More menu before operating secondary actions. Close the navigation drawer after inspecting the portal invitation link. The uncorrected first run was stopped on the obscured record action. A separate diagnostic run identified the other blocked controls with a shorter action timeout. Final reruns use the repository assertions and normal test timeouts.

## Testing

Results below are distinct runs and overlap. The 28 workflow files were selected from the generated finance inventory. Six other files cover broader page, screenshot and accessibility checks.

| Check | Result |
| --- | --- |
| Finance workflows with SHOTS enabled | 69/69 on each of desktop, tablet and mobile before the final phone and diagnostic corrections. Targeted reruns are listed separately. |
| Page checklist and UI v3 | Desktop 3/3, tablet 3/3, mobile 2 passes and one configured skip. |
| Manual screen capture | One run passed. 49 captures across 47 routes. No approved comparison implied. |
| Cash and Data Health | A mixed run changed from a Data Health failure to 40/41 passing. P723 timed out on the loading state in that repeat and passed unchanged in isolation. Both cash cases and all 12 Data Health cases passed together after the correction. |
| Focused reruns of other hosted failures | Two tablet, three mobile, two desktop Excel/Exit and two mobile Field/MDM cases passed locally. This does not establish the hosted failures were fixed. |
| Focused Node coverage | 46/46 across cash, integrity, DB foundation and i18n. All 15 measured changed files passed the repository gate against the base. 98.6% for the integrity implementation, 100% for both registrations and all 12 locale files. |
| BI volume | Both 100,000-record tests passed on the quiet six-test rerun. |
| Local services | PostgreSQL 17 15/15. MinIO and ClamAV 20/20. No skips in the service reruns. These used disposable localhost containers. MinIO used the cached Bitnami image, while CI builds a pinned upstream version. |
| Mobile registry | Passed. The crawler visited all 755 eligible routes in a registry of 756 including onboarding. It checks blanks, overflow, server failures and console errors. |
| Production build | Passed, including the PWA manifest, icons and service worker checks. Initial gzip 226.8 KB and largest script 171.7 KB against limits of 350 and 250 KB. |
| Additional targeted reruns | Support Desk passed. A six-case business-development run had one connection reset, then all six passed on a new database. HSE carbon and Inbox passed on tablet. Workers Register passed in both applicable profiles after the assertion correction. Its separate mobile run skips by design as the scenario checks all three sizes. |
| Static and integration regression | 26/26 passed on the latest test commit including lint, types, coverage, migration round trip, schema, data health, i18n, secrets, golden outputs and fresh cross-company access probe. The regression command explicitly separated Node and Playwright. |
| Related Node checks | 65/65 passed on the corrected integrity code. Includes finance, health, fixture integrity, backup, periods, numbering and security checks. |
| Final visual replay | After the mobile fix, the first desktop repeat stopped advancing and was interrupted. A clean replay passed 3/3 desktop and the tablet repeat passed 3/3 using the separate proposal directory, with no snapshot updates. All three mobile-project skips were confirmed. |
| Shard 6 follow-up | All nine affected cases passed on the corrected desktop, tablet and mobile runs (27 checks). The hosted deviation button contrast failure did not reproduce locally. The test still checks contrast. |
| Full local Node suite | `ERP_TEST_TIME_FACTOR=3 npm test` at `647794ac4` finished with 2,371 passes, 17 skips, 0 failures and 0 cancellations. The skips were five PostgreSQL and twelve S3 or ClamAV cases, all covered in the two service reruns. This full run started before the cash diagnostic. The 46 coverage and 65 related checks ran with the correction. |
| Final focused finance verification | At `b78e2ac86`, 33/33 passed on each profile (99 executions) with SHOTS enabled. The seven specs were cash-p2306, data-health, fin-p638, fin-screenshots, fin, gl-p641 and pe-p646. These overlap the earlier finance workflow set. |

## Responsive and visual evidence

The [prior layout measurements](UI-LIGHT-18-layout.csv) retain all 282 rows for English, Hindi and Telugu at 360 and 820 px. Some Telugu body text falls back to English. The samples do not establish full translation or dialog coverage.

The three light-theme axe sweeps covered all 47 routes at 360, 820 and 1280 px with no reported axe violations, horizontal overflow or undersized phone text inputs. At 360 px the probe counted 51 small controls. Inspection found 39 inside closed menus and 12 Posting Replay inputs with 44 px high clickable labels. A separate inspection found 16 selectable Posting Rules cards with short targets and led to the phone correction above.

The [proposal inventory](UI-LIGHT-18-images.csv) lists 47 routes × 3 themes × 3 widths × 2 projects. Of 846 regenerated proposals, 600 matched checkpoint hashes, 97 earlier hashes changed and 149 missing tablet views were captured. The source checkpoint retains the earlier hashes. The older local image archive was unavailable. Decoding, dimensions and nonblank checks passed for every proposal.

**Official comparison remains red.** The original comparison failed on Chart of Accounts in all three desktop themes. The supplemental pixel comparison found all 423 existing desktop references over the 1% difference limit. All 423 tablet baselines were absent. The mobile project skips this suite because 360 px is exercised inside each project. A separate comparison against the regenerated candidates passed all six theme runs. It checks repeatability only.

**What these images show.** For every proposal, the heading region exactly matches the access refusal on the corresponding Chart of Accounts screenshot. The standard SUPADM identity has no business-page access here. Preserve that boundary. Review shell and permission presentation in the proposal archive and actual page content in the separate internal-role comparisons. The latter can include empty, missing-record and missing-financial-year states. Consult the prepared examples and workflow checks for populated screens.

The light-theme signed-in pairs cover all 47 routes at 1280, 820 and 360 px. Light desktop and tablet were captured before the phone-only CSS change. The 47 final phone views were captured again after it. Of these 141 PNG pairs, 47 matched byte for byte and 94 differed. A changed hash can reflect data or time as well as styling. The refreshed phone UI v3, axe and controls checks passed. The 13 opened group selectors measured at least 44 px in both dimensions. The only visible sub-44 inputs in this probe were covered by 44 px labels.

The [signed-in inventory](UI-LIGHT-18-business.csv) adds 141 dark and 141 high-contrast pairs using the internal test roles and the same route and viewport list. These extra captures also checked the requested theme, absence of the access refusal and zero page-level horizontal overflow. There are 423 pairs in total. In dark and high contrast each, 50 PNG pairs matched and 91 changed. The full set has 147 identical and 276 changed pairs. Both gallery navigation and all archived hashes were checked. A developer spot check of the Posting Rules cards showed the GRN and RTV descriptions and approval statuses in each theme.

The three downloadable archives are `Prompt18-finance-comparison.zip` for business pages, `Prompt18-visual-review.zip` for SUPADM proposals and `Prompt18-verification.zip` for supporting results. Extract each gallery before opening `index.html`. Local archives are outside Git and need to be retained separately.

Follow [the visual review procedure](../E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). A second person who owns design or the module must compare the images at 100%, assess every change and record a named approval in GitHub. Resolve unexplained changes before proposing replacements. A candidate hash, a repeat comparison or a previous PR exception does not satisfy this requirement.

## Performance

Three cold Chromium contexts per route, 360 × 740, 150 ms latency, 1.6 Mbps down and 750 kbps up. Cache and service workers were disabled. These are medians in milliseconds from navigation on the quiet account-guard build. Content means a visible data row after the skeleton disappears. First contentful paint is a browser metric and differs from the older shell timing.

| Route | Earlier before content | Earlier busy content | First contentful paint | Skeleton | Content | Worst observed long task |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Category mapping | 3754 | 6758 | 952 | 2443 | 3589 | 58 |
| Chart of accounts | 3324 | 6025 | 952 | 2153 | 3289 | None ≥50 ms |

All six samples completed without HTTP or page errors. The earlier slowdown did not reproduce under quiet conditions. This small sample does not establish an immediate skeleton or guarantee against stalls. No speculative loading or accounting changes were made. The local CI-profile smoke verdict passed all 15 checks. Hosted results remain separate.

## Earlier CI and resumption context at 17:18 UTC

[Run 49835449623](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49835449623) covers earlier commit `647794ac4`. Hosted failures include performance smoke and browser shards 1, 4, 6 and 7. Annotations include AI visual mismatches, Support Desk, rate limits during setup, tablet Workers Register, Inbox and HSE carbon, phone action routing, contrast, tap targets, Field and MDM. The hosted performance logs and artifacts were inaccessible. The exit code does not identify the failing metric. Local focused reruns do not clear those hosted checks.

GitHub serializes manual runs on the same branch. Check [the working branch CI history](https://github.com/sahaainfra/ERP_SAP-CLS/actions/workflows/ci.yml?query=branch%3Aresume%2Ffinance-18-20261216-1524) for the run matching the final documentation tip. Earlier pending dispatches may be superseded. Require all applicable checks and independent approval before considering a release.

At 17:18 UTC the earlier run still had four E2E shards active, 16 successful jobs, five failures and one skip. The last pending dispatch before the documentation checkpoint covered `c0af975c9`. There is no green hosted verdict for the newest source. The final working branch SHA can be resolved with `git ls-remote origin refs/heads/resume/finance-18-20261216-1524`. Compare it to the checkpoint receipt before resuming.

Use the [handoff](../../../HANDOFF.md) to restart. Preserve the original snapshots, both inventories, the review archives and the source branch. Resolve remaining failures on this branch, obtain the independent review, record its commit and reviewer here, and rerun the official comparison and required CI. A merge needs separate authorization.
