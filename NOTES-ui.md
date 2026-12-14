# UI light · 01 baseline and test setup

Ran on 14 December 2026 from `origin/main` at `4987b664a29484a5f8b6f0cc284abce532124986` on branch `ui-light`. Node 24.22.3, npm 11.19.1, Linux, Chromium 156.0.8078.79. Clean install with `npm ci --no-audit` and the cloud npm cache.

| Baseline command | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 2,373 tests in 34m 31s with CI timing multiplier `ERP_TEST_TIME_FACTOR=3`. 2,354 passed, 2 failed, 17 skipped, 0 cancelled. |
| `npm run erp:tokens` | Passed. 138 WCAG AA text pairs and 68 glyphs. Generated files match Git. |
| `npm run build` | Passed. Vite reported dynamic import warnings. |
| `npm run erp:bundle-budget` | Passed. First download 289.5 KB gzip, largest script 171.7 KB gzip. |
| `npm run test:visual` | Three pre-existing screenshot failures on the desktop project. Each theme stopped at its first mismatch. |

## Existing Node failures

The suite started before tooling edits and ran concurrently with tooling work. Both failures reproduced separately after restoring a clean working tree at the main commit.

- `tests/leave.test.js:198` expects HTTP 200 for cancellation of a future leave request starting 14 December 2026. On that date the API correctly returned 422 because the leave had started. The same test passed with `ERP_TEST_NOW=2026-12-13T06:00:00Z` and `--import=./tests/helpers/test_clock.mjs`.
- `tests/tst-catalogue.test.js:33` requires more than 90% of catalogue entries to have a part ID. The original checkout mapped 3,386 of 3,810 (88.9%).

The runner skipped five PostgreSQL checks, eight S3 checks, one ClamAV check and three combined storage and antivirus checks. The corresponding CI services were absent. Logs are in `reports/ui-baseline/`.

## Follow-up on the 17 skipped checks

All 17 passed in targeted reruns on 14 December 2026 at `90662fa0a`. The counts below include previously passing tests from the same files.

| Test files | Services | Passed | Failed | Skipped |
| --- | --- | ---: | ---: | ---: |
| `tests/db-async-*.test.js`, `tests/pg-schema.test.js` | PostgreSQL 17 Alpine with max_locks_per_transaction set to 1024 | 15 | 0 | 0 |
| `tests/storage-contract.test.js`, `tests/files-object-storage.test.js` | MinIO with AES256 and ClamAV 1.4 | 20 | 0 | 0 |

The Go module download redirected to a blocked host. The storage run used Bitnami Legacy MinIO build `ecde75f9112f8410cb6cacb4b76193f1475b587e` from May 2025, which differs from CI's February 2026 pin. The disposable services were stopped after testing. Local logs are in `reports/ui-baseline/postgres.log` and `reports/ui-baseline/storage.log`.

Lint and type checking passed again. Coverage regenerated with 756 routes and the screenshot ZIP passed its integrity check.

## Existing visual failures

The unfiltered run used `PW_EXE=/usr/bin/chromium npm run test:visual -- --config=playwright.local.config.js --output=reports/ui-baseline/visual-results`. All three tests in `e2e/a0-visual.spec.js` failed at `/admin/api` at 360 × 740. Light differed by 5,295 pixels, dark by 5,323 and high contrast by 6,167. The tolerance is 1%. In the light comparison the reference shows SYSADM and the current spec uses SUPADM. Both show the access-denied view with different typography and wrapping. Later comparisons in these tests remain unverified. Preserve the original snapshots for review.

## Reproduce the tooling checks

Run from the checkout root after building. The local Playwright config selects the installed Chromium. On machines with the configured Chrome channel, omit the PW_EXE setting and the config argument.

```sh
npm run ui:coverage
mkdir -p reports/ui-baseline
cat > reports/ui-baseline/routes.txt <<'ROUTES'
/home
/hr/employees
/hr/employees/new
/tasks
/finance/dashboard
/proc/dashboard
/inv/dashboard
/proj/risk-dashboard
/hse/dashboard
/qa/dashboard
ROUTES
UI_SHOTS_TAG=01-before UI_SHOTS_ROUTES=reports/ui-baseline/routes.txt PW_EXE=/usr/bin/chromium npm run ui:shots -- --config=playwright.local.config.js
```

The report at `reports/ui-coverage.md` covers 756 registered routes from 31 modules. HR uses the first 45 registrations for prompt 13 and the next 45 for prompt 14. Spec associations are static. URLs built from runtime data may need manual verification.

All 30 captures passed. Each directory under `reports/ui-shots/01-before/` holds ten full-page light PNGs. Desktop uses 1280 × 800, touch tablet 820 × 1180 and touch mobile 360 × 740. The capture run used an isolated Playwright server on port 3120 and a separate disposable SQLite file while the visual suite occupied ports 3100 and 3101. Use a fresh tag for later runs to preserve these pictures. Reports and PNGs are local, Git-ignored outputs.

## Prompt 03 follow-up · 14 December 2026

The full Node run for the shell recorded 2,353 passes, three failures and 17 service skips. These are targeted reruns. Local logs are in `reports/ui-03/recheck/`.

- PostgreSQL 17 passed all 15 checks in the async database and schema suites. MinIO with AES256 and ClamAV 1.4 passed all 20 storage checks. These runs exercised all 17 skipped checks. The disposable services were stopped. The MinIO build was the same cached Bitnami Legacy image as in Prompt 01.
- The accountability file passed on a separate run. The leave file passed on the project test clock with both August leave in the past and December leave in the future.
- The UI test catalogue now maps 3,433 of 3,813 entries to parts and 2,293 to requirements. The thresholds are unchanged. Adding requirement labels to eleven existing test names changes their name-derived catalogue IDs.
- All six desktop and tablet shell visual checks passed with updates disabled. They compare 15 images across three themes. The header, navigation and open tablet flyout are captured separately from the development identity and page content.

```sh
PW_EXE=/usr/bin/chromium npm run test:e2e -- --config=playwright.local.config.js --project=desktop --project=tablet e2e/shell-visual.spec.js --update-snapshots=none
node --test tests/client-platform.test.js tests/tst-catalogue.test.js tests/accountability.test.js
node --import=./tests/helpers/mid_month.mjs --test tests/leave.test.js
```

### Carry over

The unmodified full-page comparisons for the ten sampled routes stop at `/tasks` at 360 px in all three themes. The reference uses SYSADM and inline filters. The current screen uses SUPADM and a Filters button with export actions. The prompt permits shell-only updates, so the original full-page references remain in place. The leave fixture still depends on the date when run without an explicit test clock.

## Prompt 05 · Sign-in

The production bundle measured 226.8 KB gzip. Lint, typecheck, build and the bundle budget passed. The full Node run recorded 2,352 passes, four failures and 17 service-dependent skips. The design check and sign-in markup check passed after UI fixes. The secret scan passed after removing temporary browser fixtures. The leave cancellation case at tests/leave.test.js:198 rejected leave that had already started. All ten leave tests passed with the mid_month helper.

### Carry over

Across desktop, tablet and mobile, 63 of 69 unchanged auth checks passed, including the forgotten-password case rerun after a serial failure. Two cases failed on each device.

- e2e/account-security.spec.js:79 submits a different current password from the one generated for the fixture.
- e2e/signin.spec.js:178 looks for users on the first page of a paginated list.

Diagnostic copies passed on all three devices when they used the fixture password and searched for the users. The tracked tests and authentication logic are unchanged.

## Prompt 06 · Settings

The signed-in shell resolves /account/settings without adding a database menu or migration row. My Profile and the account menu retain their existing controls for compatibility. Lint, typecheck, build, secret scan and the bundle budget passed (228.7 KB gzip). All nine Settings checks passed across desktop, tablet and phone, including simulated push notifications, concurrent edits and the signed-in profile flow. The combined device run had 18 passes and three viewport-specific skips.

The full Node run during development had 2,350 passes, six failures and 17 service skips. All six passed targeted reruns. The route, migration, flag and test inventories passed after the final changes. The deployment fixture passed on a stable build, and the leave cancellation test passed with tests/helpers/mid_month.mjs.

### Carry over

The existing account, profile and appearance specs passed 84 of 90 cases. Two failures repeated at each size. In zz-appearance.spec.js:39 the test searches for English Cancel after switching to Hindi. In account-security.spec.js:91 it submits a different current password from the generated fixture password. Temporary copies using the Hindi button label and the generated password passed all six reruns. The original specs remain unchanged.

## Prompt 07 · Shared page parts

Updated the shared header and action menu, KPI tiles, cards and dashboard widgets, buttons, pills, tabs, navigation labels and toast timing. Added EmptyState, Skeleton, IconBox and Truncate. The design-system Text fit sample and e2e/text-fit.spec.js cover English, Hindi, Telugu, exact amounts, mobile abbreviations, tap dismissal and dashboard actions. Page-specific adoption of empty and loading states stays with prompts 13–30.

Lint, typecheck, build, bundle budget (232.1 KB gzip) and 18 design, translation and catalogue tests passed. All 21 accessibility cases passed. The final Playwright run passed 45 cases covering the shell, text fit, header interactions and tag 07 captures of the ten sample routes on desktop, tablet and phone. The sample at 360, 600, 820, 1024 and 1280 px had equal heights within each tile row and no horizontal spill. The ten-route axe sweep at 360, 820 and 1280 px found no violations or page overflow.

### Carry over

- The full Node run passed 2,355 of 2,373 tests. Seventeen require PostgreSQL, S3 or ClamAV. The one failure at tests/leave.test.js:198 tried to cancel leave that had already started on the current clock. All ten leave tests passed with tests/helpers/mid_month.mjs. No business rules or test dates changed.
- After increasing the phone card footer targets, the 360 px sweep still flagged three small HR input targets and 33 fields below 16 px across the sample routes. Address these with the form controls.
- The full-page visual spec stopped at /tasks in each theme, then at /finance/dashboard when /tasks was excluded. A diagnostic run using soft assertions compared all ten routes in three themes at 360, 768 and 1280 px. All 90 comparisons differed. The references include the older shell and role, and Tasks also has a different filter layout. The dedicated shell comparisons passed. Keep the full-page baselines until the broader differences are reviewed separately.

## Prompt 10 · Forms and charts

Updated the shared fields, sections, action bar, line items and chart theme. Below 600 px, swipe between line cards or choose a row, then use Edit to focus its first field. The original inputs handle pasting and keyboard entry. Chart chips control the drawing. Hiding a series keeps its colour reserved and leaves the complete table and CSV available.

Lint, typecheck, the production build and the bundle budget passed. The first download was 298.4 KB gzip and the largest script was 171.7 KB gzip. All 46 focused Node checks passed across forms, charts, widgets, translations and UI v3. Chromium checks at 360, 600, 820, 1024 and 1280 px covered row editing, keyboard legend controls, stable colours, complete table data and page width. At 360 px the totals stayed above the actions on the second card and the legend grew to 20 px at 125% text size.

Tag 10 captured 15 screenshots across desktop, tablet and phone for `/admin/design-system/forms`, `/admin/sample-requests?new=1`, `/labour/workers/new`, `/admin/design-system/patterns` and `/proc/dashboard`. The browser runs used system Chromium with separate databases per viewport run and longer runner timeouts under concurrent load. No assertions or test files changed.

### Carry over

- Playwright ran 49 cases per project. Desktop had 37 passes, 10 skips and 2 failures. Tablet had 31 passes, 16 skips and 2 failures. Phone had 35 passes, 9 skips and 5 failures. The field gallery, 50-row submission, crash recovery, keyboard entry, action bar, chart accessibility and responsive grid checks passed on their applicable projects.
- All nine failures reproduced on a separate build of `b7963a86a`. In `forms-drafts.spec.js` lines 12 and 71, the estimator lacks the Import Center link gated by `xl.import.use` at every size. Three phone checks could not reach Customise (`dashboard.spec.js` line 109), Print or save as PDF (`p046-org-chart.spec.js` line 70) and Status badges (`page-patterns.spec.js` line 21). The chart table and download assertions passed before that last menu check.
- The forms and patterns visual comparisons each stopped at 360 px in light, dark and high contrast. The stored baselines include the older header and bottom navigation. Replacing those captures would approve unrelated shell changes, so the snapshots remain unchanged.
- Full `ERP_TEST_TIME_FACTOR=3 npm test` ran 2,381 cases in 1h 44m. It passed 2,358, skipped 17 and failed 6. Two BI dashboard checks flagged existing literal KPIs in `StyleGuidePage.jsx` lines 17–20, also reproduced on the starting commit. The catalogue found requirement references for 2,296 of 3,829 entries, just under 60%. The deployment rehearsal lost requests during the full run and failed the startup drill on two separate reruns.
- Two failures were date-sensitive. Leave cancellation passed with `tests/helpers/mid_month.mjs`. The vendor invoice check reproduced on the starting commit after India had moved to 15 December while SQLite still returned 14 December UTC. It passed using `ERP_TEST_NOW=2026-12-14T06:00:00Z` with `tests/helpers/test_clock.mjs`.
