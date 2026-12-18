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

## Prompt 11 · Shared breakpoints and speed

Shared CSS now uses phone through 599.98 px, tablet from 600 through 1199.98 px and desktop from 1200 px. Wide rules may start at 1600 px. No current shared rule needs the wide threshold. CSS media conditions cannot read custom properties, so the numbers mirror the sm, lg and xl design tokens. `tests/ui-breakpoints.test.js` runs the PostCSS check in `scripts/ui_breakpoints.mjs` with `npm test`. It scans all client CSS outside modules, including compound queries. The assistant layout follows the existing pinned panel role.

Table cards and the phone label observer stop at 600 px. The observer reuses the shared table helpers and preserves supplied labels. On the forms gallery, 360 and 599 px showed labelled cards. At 600, 640 and 820 px the same cells returned to table layout.

### Startup and measurements

The build and bundle budget passed. With the workspace `.env` selecting development React, the initial scripts totalled 289.0 KB gzip, down from 298.4 KB in Prompt 10 and 289.5 KB in Prompt 01. With `NODE_ENV=production npm run build`, the initial scripts totalled 224.5 KB gzip, down from 232.9 KB on a clean production build of `b7963a86a`. The largest script stayed at 171.7 KB gzip. Prompt 01 recorded no per-page load durations to compare against.

All 756 registered routes and the separate settings route use `lazyPage`. Sign-in, the command palette with shortcuts and the help panel load on demand and remain in the offline cache. All navigation links remain available while off-screen groups defer rendering icons and measuring text. The dashboard measures the grid before paint. The shell applies header spacing before paint, and the shared CSS reserves loading space for counts, directory links and dashboard content.

All 33 compiled font faces use `font-display: swap`. The eight family and weight combinations are IBM Plex Sans 400, 500 and 600, IBM Plex Sans Devanagari 400 and 600, Noto Sans Telugu 400 and 600, and IBM Plex Mono 400. No new packages, weights or images were added. Icons still use Lucide SVGs.

The production Chromium run of `e2e/ui-speed.spec.js` passed all 11 applicable checks in 2.0 minutes. The phone boundary check ran once. The test times navigation to a visible, enabled page control in three fresh contexts per screen, with service workers and tracing off. It also waits for page requests and fonts to settle. All 30 visits finished below 2,500 ms and had zero horizontal overflow. Layout shifts without recent input stayed below 0.1 over the whole load and below 0.01 after the control became usable.

Times are medians in milliseconds. The two shift columns are the largest sums across the desktop and phone visits. A separate 360 px run used Chromium network emulation at 9 Mbps down, 1.5 Mbps up and 60 ms latency, with the cloud machine's CPU. All five production medians met the budget. Of 15 simulated 4G visits, 14 were below 2,500 ms. One employee directory visit took 3,727 ms. The other two took 1,082 and 1,014 ms. These timings do not measure a physical handset.

| Screen | 1280 px | 360 px | 360 px on 4G | Load shift | Shift after ready |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/home` | 864 | 631 | 1091 | 0.00372 | 0.00372 |
| `/hr/employees` | 840 | 609 | 1082 | 0.00518 | 0.00518 |
| `/tasks` | 619 | 551 | 990 | 0.00774 | 0.00774 |
| `/finance/dashboard` | 1042 | 644 | 1205 | 0.00992 | 0.00992 |
| `/proc/dashboard` | 1458 | 726 | 1362 | 0.00143 | 0.00143 |

Both runs of `npm run erp:perf-baseline` completed with zero request errors. The first missed the bill creation target. The second met all nine targets. These API timings are independent of browser rendering.

| Journey | First p95 (ms) | Repeat p95 (ms) | Budget (ms) |
| --- | ---: | ---: | ---: |
| `session` | 53.68 | 65.86 | 300 |
| `flags_list` | 59.27 | 74.04 | 500 |
| `sample_documents_list` | 51.15 | 61.1 | 500 |
| `sample_bills_list` | 57.36 | 64.7 | 500 |
| `events_list` | 99.33 | 83.56 | 500 |
| `formula_detail` | 40.23 | 53.99 | 300 |
| `calc_bench` | 51.87 | 58.68 | 300 |
| `bill_create` | 1281.22 | 154.56 | 800 |
| `file_upload` | 134.78 | 173.73 | 800 |

### Verification

Lint, typecheck and 21 focused tests passed on the final code. Tag 11 captured all 30 production screenshots for the same ten routes as Prompt 01 at 1280, 820 and 360 px. The build after the list CSS range syntax adjustment produced the same hashed assets.

`e2e/performance.spec.js` exercises the appraisal workflow. It passed in 1.4 minutes on desktop, 1.2 minutes on tablet and 1.0 minute on phone under concurrent test load. All 21 production browser checks for this prompt passed across the three sizes, including sign-in deep links, help in Telugu, lazy page loading, search, keyboard shortcuts and rail navigation. The feature-flag request count in `perf-p16604.spec.js:43` was 16 with development React and one with production React on each size. No API or feature-flag logic changed.

### Width inventory

Original widths across `src/client` in px, em and rem were 1100px, 1200px, 1279px, 1280px, 1440px, 30rem, 37.4375rem, 37.5em, 37.5rem, 400px, 40em, 40rem, 47.9375em, 47.9375rem, 47.99em, 480px, 48em, 48rem, 56.1875rem, 56.25rem, 599px, 600px, 640px, 64em, 64rem, 75rem, 767px, 768px, 800px, 899px, 900px.

Module stylesheets still using other widths, relative to `src/client/modules/`

| Widths | Stylesheets |
| --- | --- |
| 30rem | `inv/inv-cls.css` |
| 30rem, 37.4375rem, 40rem, 47.9375em, 47.9375rem | `fin/masters.css` |
| 37.5em | `hse/dashboard.css`, `hse/esg.css`, `ui/DashboardPages.css` |
| 37.5rem | `eng/ProjectActivityPage.css`, `eng/SampleDocsPage.css`, `mdm/CommonMasterPage.css`, `mdm/ItemCategoriesPage.css`, `mdm/ItemMigrationPage.css`, `mdm/ItemPage.css`, `mdm/LookupListManagerPage.css`, `mdm/MasterRecordsPage.css`, `mdm/NewItemPage.css`, `mdm/QualityRulesPage.css`, `mdm/RateAnalysesPage.css`, `mdm/RateLibraryPage.css`, `mdm/StatutoryPage.css`, `msg/AnnouncementsPage.css`, `msg/AutoGroupsPage.css`, `msg/InstructionRegisterPage.css`, `msg/LicenceRegisterPage.css`, `msg/NewAnnouncementPage.css`, `msg/NewConversationPage.css`, `pol/MyPoliciesPage.css`, `pol/PolicyDraftsPage.css`, `pol/PolicyEditorPage.css`, `pol/PolicyRegisterPage.css`, `ui/SettingsPage.css` |
| 37.5rem, 75rem | `iam/pages/login.css` |
| 40em | `ui/DashboardDesignerPage.css` |
| 40em, 64em | `core/pages/ConnectorsPage.css` |
| 40rem | `plan/plan-cls.css`, `site/site-cls.css` |
| 40rem, 47.9375rem, 56.25rem | `bill/mb.css` |
| 40rem, 48rem | `proj/proj-cls.css` |
| 47.9375em | `qa/qa-test-pages.css` |
| 47.9375rem | `ctr/registers.css` |
| 47.99em | `iam/pages/OrgChartPage.css`, `iam/pages/OrganisationPage.css` |
| 48em | `core/pages/about-page.css`, `iam/pages/RolesPage.css`, `iam/pages/UsersPage.css` |
| 56.1875rem | `mdm/ItemMasterPage.css` |
| 64rem | `hr/hr-pages.css` |

### Carry over

- The nine Prompt 10 browser failures also reproduced in the production rerun. Both draft tests could not reach Import Center at all three sizes. The three phone menu checks still could not find Customise, Print or save as PDF, or Status badges.
- `npm run test:visual` stopped at `/admin/control` at 360 px in all themes. The stored baselines differed by 27,808 pixels in light, 11,628 in dark and 16,332 in high contrast. A separate run on `b7963a86a` produced pixel-identical actual screenshots in all three themes. The stored baselines remain unchanged.
- Full `ERP_TEST_TIME_FACTOR=3 npm test` ran 2,384 cases in 88m 42s. It passed 2,360, skipped 17 and reported seven failures. Six match the Prompt 10 run above, covering two BI assertions, the vendor invoice export, leave cancellation, the deployment rehearsal and catalogue coverage.
- The seventh failure counted four literal lengths in the list media queries before the final change. The equivalent range queries now pass the unchanged design check. All 21 focused cases including the literal, breakpoint, text size and performance suites passed on the final code. The full suite was not repeated after that fix.
- One of three simulated 4G visits to the employee directory missed the 2.5 second target. The production median was 1.082 seconds. Check the slow visit on a physical phone when available.

## Prompt 12 · Dashboards

Started from `590385764` on `ui-light-12`. The changes are confined to client UI, English, Hindi and Telugu labels, and tests. No server, schema, permissions, menu entries, flags or package changes.

- Management Home now shows six personal counts, the existing filters and role-specific cards. It reserves space during loading. Users can still arrange their personal layout.
- Field Home uses the working site and permitted navigation entries. Photo sends the user to the photo step after the required site, day and report selection. The shortcut remains separate from starting a normal daily report.
- Dashboard filters use the existing scope and date fields. Phone filters open in a sheet. Compare is available on widgets that return previous-period trends. Local sorting keeps the original query data and links. Widget failures can be retried independently.
- The 23 affected routes are ticked in the generated, Git-ignored `reports/ui-coverage.md`. A copy accompanies the screenshots.

### Verification

| Check | Result |
| --- | --- |
| Lint, typecheck and focused checks | Passed. All 17 tests for dashboard layout, translation keys, design literals and breakpoints passed on the final code. |
| Final Home and Field check | 7 passed, 2 skipped by viewport. All six Home and Field screenshots were regenerated after the loading fix. |
| Production build and bundle budget | Passed. First download 225.0 KB gzip, largest script 171.7 KB gzip. |
| Dashboard, widget, field and related browser tests | Desktop, tablet and mobile ran 162 cases. After targeted reruns, 132 passed, 24 were skipped by the specs and 6 inventory checks failed as described below. |
| Additional Home, Site, Finance, Workforce and overview tests | 35 passed, one duplicate viewport case skipped. The three additional multi-width Site scenarios passed. |
| Speed | 11 passed, one skipped. Across three cold visits, median time to the first usable Home control was 702 ms at 1280 px and 581 ms at 360 px. Worst Home layout shift was below 0.006. |
| Screenshots | Tag 12 captured 34 routes at 1280, 820 and 360 px. All 102 captures passed and matched the target widths. |
| Full Node suite | `ERP_TEST_TIME_FACTOR=3 npm test` ran 2,386 cases in 83m 47s. 2,364 passed, 17 skipped and 5 failed. One of those five was a field translation check fixed during the run. The updated translation and dashboard checks passed separately. |

### Carry over

- The two reference PNGs were unavailable. The written light-theme specification guided the layout. Pixel matching against those images remains unverified.
- Some roles receive no inline project progress, stock or messaging data on Home. The cards use available widgets and permitted report links. The billing chart needs a nonzero visible monetary measure. Field Home retains the existing company-wide task scope.
- Four failures from earlier runs remain. Two Node BI checks and two inventory scenarios at each viewport flag the four example KPIs in `src/client/modules/ui/StyleGuidePage.jsx`. The other Node failures are the elapsed leave date in `tests/leave.test.js` and the requirement-reference threshold in `tests/tst-catalogue.test.js`.
- The scoped visual comparison stopped at the 360 px BI Control Tower access-denied screen in all three themes. The saved screenshots use a different shell, navigation and development role. No baselines were overwritten. The screenshot archive includes expected, actual and difference images.

## Prompt 13 · HR and attendance, part 1

Started from `f9b3c4653` on `ui-light-13`. All 45 Prompt 13 routes were opened and ticked in the Git-ignored `reports/ui-coverage.md`. A tick records a route review. The full test suites still have failures.

- Updated the HR pages, module CSS and English, Hindi and Telugu labels. The employee and deployment cards put the person, date and status first. List reports use the available date and status fields and preserve the server's default ordering.
- Complete local tables use shared sorting and filtering. Register cards and desktop rows use the same filtered records. Calendar days remain actions and totals retain their original meaning. Form actions use the shared action bar. The candidate board scrolls inside its own container.
- Kept the server, schema, seeds, API calls, permissions, validation, workflows and menu unchanged.

### Tables that need server sort

These responses are paged or capped. Sorting the returned slice would misrepresent the full set. Kept existing order and controls pending server support.

| View | Current limit |
| --- | --- |
| Employee 360 changes and onboarding | 30 changes and 500 onboarding rows |
| Roster planner | 300 employees and 200 recent changes, with the latest 15 changes shown |
| Policy assignment levels and anomalies | 500 assignments and 200 anomalies |
| Today's attendance | 200 site summaries and 200 punches per drilldown bucket |
| Attendance and leave approvals | 200 assigned workflow items |
| My leave | 50 applications |
| Regularisation, overtime and manual requests | 25 rows per server page |

The candidate board also has a 1,000-record cap. No new client sorting was added there.

### Verification

| Check | Result |
| --- | --- |
| Lint, typecheck, build and bundle budget | Passed. The production build measured 225.1 KB gzip for the first download and 171.7 KB gzip for the largest script. |
| Focused tests | All 16 passed, including design tokens, language keys and table controls. |
| Languages and layout | Checked 45 routes and 23 populated variants in English, Hindi and Telugu at 360 and 820 px. No page-level horizontal overflow or JavaScript errors in 408 views. |
| Interactions | Eight passed. Checked calendar sorting, filtering and phone cards, board containment, five create actions and card field order. At 360 px the board held 2,529 px of content inside 336 px. |
| Accessibility | All 45 routes at 360, 820 and 1280 px had zero axe violations and zero page overflow. The phone rerun reduced small targets from 56 to zero and small input text findings from 155 to zero. |
| Screenshots | Reviewed 135 before and 135 after images from `npm run ui:shots` at 1280, 820 and 360 px. All 270 matched the expected widths. The archive includes 23 additional captures with synthetic test data. |
| Full Node suite | `ERP_TEST_TIME_FACTOR=3 npm test` ran 2,386 cases in 128m 33s. 2,360 passed, 17 skipped, 8 failed and 1 was cancelled. |
| Playwright | Ran all 20 listed specs across desktop, tablet and mobile. The first run had 113 passes, 58 skips and 51 failures. The route crawl passed. The tablet punch test passed on retry. The desktop deployment retry reached the same missing New crew locator as tablet and mobile. |

### Fast 3G on mobile

The two largest English pages by cold transfer size were both populated detail views. Each had one timed Chromium visit at 360 px with cache disabled, 150 ms latency, 1.6 Mbit/s download and 750 kbit/s upload. Times start at navigation. Content means the main heading was present and the main skeleton had cleared.

| View | Transferred | Boot shell | Loading skeleton | Content | Last observed response | Longest task | Largest frame gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Requisition detail | 960,415 B | 966 ms | 2,639 ms | 3,786 ms | 17,986 ms | 100 ms | 83 ms |
| Employee 360 | 957,074 B | 933 ms | 2,554 ms | 3,688 ms | 18,053 ms | 68 ms | 100 ms |

The shell appeared in under a second. The page skeleton took about 2.6 seconds. Each run recorded one task over 50 ms. Neither showed a sustained freeze. Immediate skeleton display remains unverified.

### Carry over

- Start with the failed browser checks. Twenty leave-page cases stopped during setup when the future leave date crossed into January without accrued days. Three leave cancellation checks could not find the cancel control. Verify the ledger dates and eligibility before changing any UI.
- Thirteen HR deployment checks and the deployment scenario at each width looked for create actions inside the search region. The desktop scenario initially timed out on submission and reached that locator on retry. The shared list places them outside that region. The buttons worked in direct checks. One policy navigation case timed out. Two daily attendance checks expect “match” in the shared “No results for these filters” message.
- Two page inventory runs under the SUPADM identity each flagged 129 missing titles across 43 routes and three widths. Investigate the role and page state. Six visual runs stopped at the 360 px HR overview in light, dark and high contrast. Review the supplied differences before accepting any baseline. No saved snapshots were overwritten.
- Node failures cover two BI literal KPI checks in the style guide, two deployment checks, the 100,000-row lookup timing threshold, leave cancellation after the start date, the zero-downtime switch and the test catalogue requirement threshold. A separate deployment rehearsal timed out.
- Recheck residual translated labels, long sort headings and role-specific data on a physical phone. Server-provided values and some shared list labels can still appear in English. The full suites preceded the final touch adjustments and wiring of two existing translated employee hints. Rerun them after addressing the failures above.

## Prompts 12 and 13 · Merge follow-up

These results supersede the failure counts in the two earlier sections for the checks rerun here. The comparison point was GitHub `main` at `590385764`.

- The shell gives denied pages and registered detail routes meaningful document titles. The dashboard uses the shared phone header again. Customise and secondary actions are in More, and Save stays visible during editing.
- The style guide renders its typography examples from one collection and derives both money displays from one amount. The dashboard scan still detects a planted hard-coded figure.
- Test fixtures keep the three leave applications in the same accrual year. The browser cancellation scenario selects two future working days and follows the chosen year. The ledger unit test fixes the clock between its past and future applications.
- List tests find the create button in the heading, verify readers cannot create, and check the current empty message. The catalogue now associates the existing filter, sort, column and export tests with their corresponding List Report requirements. Validation thresholds, roles, server code and workflows are unchanged.

### Verification

- Lint, typecheck, production build and bundle budget passed. The first download was 225.1 KB gzip and the largest script was 171.7 KB gzip.
- 50 distinct focused Node tests passed across the reruns. All nine failed or cancelled cases from the Prompt 13 Node run passed individually or in their suites. The full 2,386-case suite was not repeated.
- Two old rehearsal processes were still serving test builds on ports 3391 and 3392. After stopping those processes, all three deployment tests passed in an isolated copy of the source and scripts without generated client assets. The zero-downtime test initially saw connection resets under concurrent load and passed on a separate run with its original assertions.
- 65 distinct functional browser checks passed across the reruns, with 28 desktop, 29 tablet and 8 mobile cases. The HR page checklist passed on both desktop and tablet projects at 360, 768 and 1280 px. The phone dashboard checks include editing, saving, resetting, Escape and focus return. All 34 refreshed phone captures passed.

### Carry over

The visual suite still reports differences at 360 px for `/hr` and `/bi/control-tower`. Compared with a separate production build of `590385764`, the final render was pixel-identical at both routes in light, dark and high contrast. These are the first failures in the two scoped runs. They do not verify later visual comparisons. The visual account sees access-denied states and the stored baselines use an older shell. The tablet project also lacks its own reference images. Saved baselines are unchanged. The design owner can review the six comparisons under the process in `docs/erp/E2E_EVIDENCE.md`.

## Prompt 14 · HR and attendance, part 2

Reviewed the last 45 HR routes, from `/leave/balances` through `/disciplinary/mine`, plus the 11 attendance routes named in the brief. All 90 HR rows in the generated `reports/ui-coverage.md` are ticked. All 56 routes in this pass opened in Chromium with isolated test records. None required a code-only tick. The standard screenshot account has no linked employee, and bare detail URLs omit the record ID. The populated checks used linked employees and record IDs to exercise those views.

- The gate shows India time and the selected direction or crew count. The clock updates independently of the forms. Punch and kiosk buttons measure 72 px high at 360 and 820 px. The original punch handlers, photo consent, offline queue, reset timer and geofence checks remain in place.
- Forms use the shared action bar above phone navigation. The register pages use the existing table controls, status badges and localized card labels. Complete tables keep their original order until the user chooses a sort. The year-end table retains its caption.
- The server still orders balances by employee, workers by descending worker code, wage rates by newest effective date, certifications by expiry and the remaining reports by descending document number. Date chips use the applicable effective, expiry, claim start, trip start, last working or SLA date. These reports have no suitable authenticated-user filter key.
- Filled 219 Telugu HR entries and 151 Telugu performance entries. Corrected the empty grievance detail message in English, Hindi and Telugu. The remaining inline styles in Part 2 set bar dimensions from data.
- Compared the JSX with the starting commit `f65dc8aad`. All 3,109 checked attributes and handlers and 245 request and query expressions matched in 57 files, accounting for the shared table props that forward IDs and accessible names.

### Tables that need server sort

| View | Why local sorting would be misleading |
| --- | --- |
| Labour ID cards | Worker lookup requests 100 rows. |
| Letter requests | The service caps personal history at 100 and the HR queue at 200. |
| Skills and mandatory training | The matrix limits people to 300. Compliance returns an offset and limit slice. The separate training cost groups are complete. |
| KPI evidence and team performance | Evidence returns up to 300 records and the team view takes up to 300 people. |
| Expense approvals and analysis | The worklist uses 200 assigned tasks. Each analysis group returns its top 50. |
| Disciplinary cases, including the personal view | The service limits the list to 500 cases. |

The expense lines and clearance worklist are editable forms. Their input order stays intact for validation and submission. The attendance exceptions from Part 1 still apply.

### Verification

- Lint, typecheck, the production build and the bundle budget passed. The first download measured 225.2 KB gzip and the largest script 171.7 KB gzip. All 24 focused UI, routing, translation and table tests passed.
- Captured and reviewed 168 images per tag with `ui:shots`, covering 56 routes at 1280, 820 and 360 px under `14-before` and `14-after`. The generated coverage report and screenshots live under ignored `reports/`. The test identity bar and navigation can appear partway down a full-page capture.
- Checked 336 populated views across English, Hindi and Telugu at 360 and 820 px. The checks included the longest visible labels. No page errors, horizontal page overflow, unhandled text spill or undersized controls were reported. The accessibility runs covered all 56 routes at 360, 820 and 1280 px. They reported no violations, overflow, tiny inputs or small targets. The route crawler and both desktop and tablet page checklists passed.
- Ran all 26 relevant Playwright specs on three projects. Counting the last unmodified result for each case gives 209 passes, 80 built-in skips and 14 failures. The original specs and reference images are unchanged. The supplemental diagnostics below are excluded from the totals.
- The full `npm test` run reported 2,362 passes, 17 skips and 7 failures. The helpdesk timing check passed separately. All three deployment tests passed on retry in a separate copy of the same source and scripts without generated client assets. The zero-downtime rehearsal failed under concurrent load and in the separate copy. It passed alone in the workspace with the built client. The two remaining Node failures are in page audit.
- The final gate CSS change gives the large button labels enough line height to prevent a false truncation tooltip from intercepting a tap. Refreshed all nine gate captures and tested the production build in each language at both widths. All three primary buttons were reachable and 72 px high. A first tap on the kiosk direction or a crew member updated the status in 5–20 ms. The full suites preceded this CSS adjustment. The punch, crew, kiosk, anomalies and report workflow passed again on desktop, tablet and mobile. Tablet needed its own test database because it shares the company code GPD with desktop.

### Fast 3G on mobile

Ranked the English routes by transferred resource bytes, excluding Socket.IO. The initial sweep put expense policies and the draft claim first at 924,633 and 923,408 bytes. Playwright used Chromium at 360 × 740 with a cold cache, 150 ms latency, 1.6 Mbps down and 750 kbps up. Times below are from navigation on the final build. The tap column measures pointer down to the matching DOM update without saving anything.

| Route | First paint with shell placeholders | Page loading indicator | Heading without skeleton | Last resource including background work | Tap |
| --- | ---: | ---: | ---: | ---: | ---: |
| `/expenses/policies` | 1.05 s | 2.33 s | 4.39 s | 20.81 s | Edit 20 ms |
| `/expenses/claim` | 1.02 s | 2.45 s | 4.56 s | 18.40 s | Add line 12 ms |

The final run recorded maximum frame gaps of 333 and 183 ms respectively. Earlier runs under load reached 1,067 ms. Both actions responded promptly after load. Startup still needs profiling before the no-freeze goal can be confirmed.

The transfer ranking varied with background requests on a repeat sweep. Also tested the next two pages under the same throttle. Worker registration painted at 1.08 s, showed the loading indicator at 2.18 s and displayed its heading at 3.13 s. Separation detail painted at 0.96 s, showed the indicator at 2.30 s and displayed its heading at 4.45 s.

### Carry over

- Resolve the two page-audit failures in `tests/tst-page-audit.test.js`. They reproduced on retry. The static scan flags `src/client/modules/ui/StyleGuidePage.jsx:15` for hard-coded figures, which also leaves one open audit issue. The file is unchanged from `f65dc8aad` and outside HR.
- Six browser failures come from two draft tests on each project seeking an Import Center link on `/est/import`. Two more come from the desktop and tablet worker tests looking for “match” in the shared empty state, which says “No results for these filters”. Temporary diagnostic copies using the existing Estimates link and the current empty text passed all eight applicable cases after a retry. Update the expectations with the owners of those flows.
- Six visual tests stop at the 360 px `/att/punch` access-denied screen in light, dark and high contrast. Desktop references show the old shell. Tablet reference files are missing. Review them under `docs/erp/E2E_EVIDENCE.md` before promotion. The interrupted comparisons leave later routes unverified by those tests.
- Profile the cold startup pauses and repeat on a physical gate device. Browser tests used simulated touch, synthetic records and the test camera and location flows.

## Prompt 15 · Approvals, workflow, tasks and alerts

### Changes

- Applied the shared light theme across the 53 routes. Six small stylesheets now share rules in `eng-pages.css`. The workflow canvas and the authority grid scroll within their own areas. In the latter, configured columns appear by default. Search and **Show empty columns** expose unconfigured entries. Draft edits remain in the grid.
- Both approval inboxes emphasize requester and amount. Approve is primary and Reject uses the shared danger style. The manager inbox waits 300 ms after typing or searches immediately on Enter. Overdue uses the existing SLA filter, including escalations. By me opens the user’s submissions. Today counts and highlights due dates in India time on the current page. The service has no today filter, so the full queue and its order stay intact.
- Used the shared plain table toolbar, sorting, search and filters for complete datasets, including document evidence and approval lines. Preserved row actions and server ordering. The import history test now locates its existing “File or person” field by name because the templates table also has search.
- Added shared loading, error and empty states, form action bars, status badges, KPI tiles and tap-to-read text. English, Hindi and Telugu each have 3,180 eng keys with matching placeholders. Record content, server messages and codes are retained as supplied.
- No changes to server logic, schema, API contracts, permissions, workflow decisions, validation or dependencies.

### Tables that need server sort

- Paged collections retain the available server search and sort. These include the accountability ledger, alert centre, approval matrices, communication and consent logs, delegations, deliveries, devices, document register, exceptions, generated documents, import jobs and their preview and error rows, approval inbox, my tasks, sample documents, signatures, submissions, template library and workflow versions. The inbox already supports urgency, age and amount. My tasks has due-date ordering.
- Bounded collections include rule dry runs (200), rule runs (10), authority history (20), recent communication and accountability activity (15), top failing controls (8), form records (100), notification gaps (100), people lookup (50) and workflow attention rows (100). Global sort or search beyond those limits needs server support.
- The authority matrix, document types, escalation levels and thresholds, import column designer, notification preferences and RACI are editable grids. Their row or column positions identify settings or steps. They retain the editor’s order and controls.

### Checks at the first merge

- The full lint, type check, production build and bundle budget passed. The last build measured 225.3 KB gzip on first download. The revised files also passed targeted lint. The 360 px accessibility sweep passed for all 53 routes, as did the device matrix and sign-in tests. The approval chips, table tools and authority controls passed interaction checks at 360, 820 and 1280 px.
- The UI tests now target the task view buttons and delivery select precisely, handle a visible action alongside an empty state and use a fresh capture timestamp for the offline conflict scenario. The previous fixed date triggered the seven-day confirmation rule before conflict resolution.
- All 159 before captures are available locally. Two Authority Limits captures needed a full-height Chromium fallback after the regular screenshot command timed out.

### Verification resumed on 15 December 2026

The checkpoint was `bb076e90de0b0ef23b07f9718bd38717054799b7`. Its temporary databases, traces and captures were absent on this machine. Verification used isolated test databases and fresh workers on Node 24.22.3, npm 11.19.1 and system Chromium. The existing development database was left intact.

- The checkpoint's notification totals test passed. The desktop page checklist passed, then tablet repeated the same company code and received HTTP 409. The checklist and UI layout sweep now create separate companies and wait for the route heading before measuring. A shared-database run of both specs on Workflow Definitions passed all six desktop and tablet cases. The full 53-route sweeps also passed.
- The preferences test now waits for the language PATCH retry, checks that the field is enabled with Telugu selected, then reads the persisted language. The first attempt had polled while the write was pending. The isolated retry passed. The device matrix stalled during a field navigation in the combined run. A fresh browser and test database passed 38 journeys on six devices.
- Across the 32 specs, 289 of 381 cases passed after those two retries, 86 skipped by project or test condition and six visual cases failed. The 755-route phone crawl reached 100% without findings, including `/bill/client-bill-new`. The manual capture job recorded 59 screens with no errors.
- At 360 px, the 53-route accessibility sweep found no axe violations, horizontal page overflow or undersized targets in the controls it measures. It reported inputs below 16 px on 36 routes. The shared Favorites control uses the compact size on a desktop with a mouse. With touch enabled it met the 44 px minimum on all three additional desktop examples.
- The seeded English, Hindi and Telugu passes at 360 and 820 px covered 318 combinations with no page errors, denied routes, page overflow or small targets in the measured set. At 820 px the import designer's justification help scrolled inside the input. Home and End reached positions 0 and 30 in all three languages without altering the text.
- The clean-checkout Node run had 2,366 passes, 17 skips and three failures out of 2,386. All three deployment tests passed both independently and in the full run. A document queue query took 1,345 ms under load against a 500 ms limit. All five document intelligence tests passed in isolation. The other two failures came from the audit classifying the Style Guide's sample figures as business records. The typography and status samples now live in a separate fixture module with their original values. All four page audit tests passed, including detection of real hard-coded figures in the test example.
- Separate service runs covered all 17 skips. PostgreSQL 17 passed 15 checks. The cached Bitnami Legacy MinIO image and ClamAV 1.4 passed 20 checks. This uses the earlier MinIO build described in Prompt 01. The disposable containers were stopped.
- Full lint, type checking and the E2E isolation audit passed. The full Node run preceded the Style Guide fixture change. Only the affected test files and browser checks were rerun after the refactor. The server, schema, authorization, workflow and audit rules were unchanged.

### Visual evidence

Compared 159 pairs at 360, 820 and 1280 px, using `0a4c14632` for the previous UI. Two older Authority Limits images required a full-height Chromium capture. All 159 after captures passed the standard command, including the phone task page. The older Accountability page measured 391 px at a 360 px viewport. The new capture fits 360 px. The local archive `reports/ui-shots/15-review.zip` contains the comparison viewer, populated examples and verification data. The 53 opened routes are marked in `reports/ui-coverage.md`.

The six outstanding visual cases stop at Workflow Definitions at 360 px in light, dark and high contrast. The desktop project references show the former shell and SYSADM. The test uses SUPADM. Tablet project references are absent. These tests did not compare later pages. The new captures remain separate from tracked references pending the named review described in `docs/erp/E2E_EVIDENCE.md`.

### Cold Fast 3G on the rebuilt client

The production build passed its 225.3 KB gzip first-download budget check. Nine Style Guide contrast, text-fit and dashboard checks passed across the three browser projects after the sample data refactor.

Each page was measured three times in fresh Chromium contexts at 360 × 740 with cache disabled, service workers blocked, 150 ms latency, 1.6 Mbps down and 750 Kbps up. Other verification jobs had stopped. The table gives median times from navigation and the longest task across the three loads. First contentful paint is the first visible boot content. The heading marks the page component appearing and does not measure completion of every data request.

| Route | First contentful paint | First skeleton | Page heading | Longest task |
| --- | ---: | ---: | ---: | ---: |
| `/notifications/preferences` | 0.960 s | 2.023 s | 3.118 s | 53 ms |
| `/admin/templates` | 0.960 s | 2.148 s | 3.054 s | 83 ms |

The much longer pauses in the provisional results did not recur on this runner. These timings are from emulation. A physical device was not tested.

## Prompt 16 · Users, access and administration

Resumed from the verified checkpoint `2445442003ea907a8b3354368ee9ff3d09b9370a` on `resume/ui-light-16-verified`. The comparison base is `fc63c5029a9436b4f652ce004605132cfc11aae3`. Scope covers 21 IAM and nine administration routes. The login screen, access rules, API contracts, server, database, seeds, migrations, workflows and dependencies are unchanged.

### Screen and interaction changes

- The screens use the shared page header, overflow actions, KPI tiles, loading and error states, action bars and tap-to-read text. Security screens link back to Settings. Closed admin disclosures defer rendering their report table until first opened.
- The three languages each provide 1,628 IAM keys and 183 administration keys with matching placeholders. The last pass covered dynamic form titles, permission state, record history, invitation details and accessible action names. It retains the English accessible text, record identifiers, original server text and export fields.
- The Telugu backup status uses the short form “ధృవీకృతం”. The admin link rule leaves the shared KPI layout intact. At 360 px the verified status measured 94 px in a 146 px link on five observations.
- Short tab groups keep their alignment. If the tabs are wider than the row, scrolling starts at the first tab. This keeps the Assignments tab reachable on user details. Returning from a reloaded segregation-of-duties rule waits for the list query before returning focus. The regression test holds the list request until Back closes the detail.
- The serial sign-in test checks that a real lock exists before extending its expiration for the later unlock scenario on the disposable IAM database. The one-minute application default is unchanged.

### Tables that need server sort

- Users, Roles and organisation lists keep their existing server search, filter and sort options. Additional global orderings of those paged lists need server support. Only complete local datasets use the shared local sort and search.
- Assignments, review queues, approval queues, login activity and bounded histories keep the supplied order. A sort of the loaded subset would give a misleading view of the full result. Editable permission matrices, geofence coordinates, bulk entry and previews retain their meaningful order.
- Effective permissions keeps record and result scope and URL search. The screen shows up to 100 rows at a time. CSV export uses the complete filtered set.

### Layout and visual evidence

- Compared 90 pairs of full-page light-theme screenshots at 360, 820 and 1280 px. The standard development fixture shows disabled features on nine pages, redirects an already authorised visitor away from Welcome and cannot load three personal account screens. A second comparison covered those 13 routes at all three widths using enabled test features, an onboarding account and signed-in test sessions. Session counts, backup times and company identifiers vary by fixture.
- The seeded review covered all 30 routes in English, Hindi and Telugu at 360 and 820 px. After targeted repeats there were no denied pages, uncaught page errors, horizontal page overflow, clipped measured labels or undersized measured controls. The onboarding account receives expected HTTP 403 responses for shell services unavailable before role assignment.
- All 18 visible action-bar measurements cleared the phone navigation when scrolled into view. On Authentication Policy the form starts below the visible content in the English and Hindi development layout. The bar passes behind the navigation while entering the viewport. Once pinned, its bottom was at 590 px against a navigation top of 664 px. Twelve edit, move and clone dialog checks and 72 first/last tab checks passed.
- The 360 px automated accessibility sweep covered 29 routes. It found zero axe violations, page overflows or undersized targets in the measured set. The first pass found input text below 16 px on 15 routes. Applying the shared body-lg token on phones brought this count to zero. The 14-case mobile retry also passed sign-in, unlock, user lifecycle, sessions and page layout. Onboarding is covered by separate account and layout checks.
- Backups with real timestamps exposed intermittent overflow at 360 px. A populated time value can wrap between the date and time. All 15 follow-up measurements over the three languages had zero page overflow. The backup workflow checks the time container at 125% text size in dark and high contrast modes.
- The connector form filled its initial sync time with the Indian date at UTC midnight. Between 00:00 and 05:30 IST that was in the future. It now serialises Indian midnight as a UTC instant. The server, validation and manual entry remain unchanged. The test checks the displayed instant and a real pull of duplicate synthetic punches. All six backup and connector runs passed across phone, tablet and desktop.
- A late translation refresh let the shell replace the full Segregation of Duties Rules title with the shorter menu label. The shell now applies its default title when the title text or path changes. The existing title assertion and rule approval flow passed on all three projects.

### Fast 3G

An English 360 × 740 ranking of all 30 routes by transferred scripts, stylesheets and API responses put Support and Help first. Localised data, permissions and waiting for deferred requests affect that ranking. Three cold runs of each page used fresh Chromium contexts, disabled cache, blocked service workers and 150 ms latency at 1.6 Mbps down and 750 kbps up. Values below are milliseconds from navigation, apart from the byte counts. First paint and first contentful paint coincided. Ready means an h1 had appeared and the main area had no skeleton or busy marker. The last column is the longest main-thread task observed.

| Route | Run | Bytes | Boot shell | Paint | Loading placeholder | Heading | Ready | Longest task |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| /admin/support | 1 | 876027 | 1018 | 1044 | 2803 | 3723 | 3924 | 105 |
| /admin/support | 2 | 876028 | 1010 | 1028 | 2901 | 3865 | 4052 | 115 |
| /admin/support | 3 | 876027 | 1036 | 1056 | 2884 | 3784 | 3972 | 91 |
| /admin/support | Median | 876027 | 1018 | 1044 | 2884 | 3784 | 3972 | 105 |
| /help | 1 | 866150 | 1005 | 1032 | 2874 | 4455 | 4455 | 201 |
| /help | 2 | 866152 | 963 | 976 | 2711 | 4308 | 4308 | 89 |
| /help | 3 | 866150 | 963 | 992 | 2845 | 4621 | 4621 | 112 |
| /help | Median | 866150 | 963 | 992 | 2845 | 4455 | 4455 | 112 |

All six loads finished with no HTTP failures or uncaught page errors. The boot shell appeared at about one second, with a distinct loading placeholder around 2.8 seconds. The browser recorded tasks longer than 50 ms. These measurements do not establish instantaneous loading or uninterrupted interaction on a physical phone.

### Verification

- The initial production build passed with a 225.6 KB gzip initial download and 1,171 scripts. Lint, type checking, 56 focused tests including connector APIs and shell behaviour, the declared-route check (5,333), the credential scan and the isolation audit (504 specs) passed.
- The first full Node run on the input checkpoint in a clean checkout without dist took 13,847 seconds. It reported 2,362 passes, seven failures, 17 skips and zero cancellations. Running six affected files serially passed 25 of 27 cases. The helpdesk, document extraction, BI, list performance and first deployment failures cleared. The zero-downtime drill passed on a subsequent run without a concurrent build. PostgreSQL 17 passed 15 tests. MinIO and ClamAV passed 20 in a separate service run. Those groups include cases skipped in the default run.
- The second all-features crawl reported 755 routes, 100% coverage and zero findings. It cleared the first run's blank commissioning page. Browser results combine the initial project runs and focused repeats. The temporary worker configuration allowed longer startup, action and expectation times. It retained test-specific limits, assertions and the one-percent visual tolerance.
- After the multilingual and measured layout checks, all 30 Prompt 16 rows were ticked in the ignored coverage report. The 164 previous ticks were retained. These ticks record page checks, with visual approval tracked separately.
- The restore-point test kept seeing build rp-A when rp-B was expected. Port 3392 was still served by a detached process from the interrupted smoke check in the disposable checkout. A copy changing only the port to 3692 passed. After verifying the old listener's PID and deleted release directory, the test server was stopped and the original test passed on 3392 in 31 seconds. All seven initial failures were reproduced or investigated and passed on retry. The local full-suite record combines the original run and retries. GitHub reran all four unit shards on the corrected code.
- The registry-wide responsive phone test timed out twice while background requests were still pending. An isolated run completed in 26 minutes with the original 45-minute limit and no assertion changes. Latest results across the 46 mapped files and the additional organisation chart spec follow.

| Project | Passed | Skipped | Failed |
| --- | ---: | ---: | ---: |
| Desktop | 137 | 9 | 0 |
| Tablet | 134 | 12 | 0 |
| Mobile | 138 | 8 | 0 |
| Total | 409 | 29 | 0 |

### Visual review history

The six original failures were in `e2e/a0-visual.spec.js`. They stopped at the /admin/control access screen at 360 px. The original desktop references differed by 27,808 pixels in light, 16,332 in dark and 11,628 in high contrast. The original references contain the older shell. Tablet references were missing. The mobile project skips this spec because the spec sets its own widths.

The separate review set covers all 29 non-onboarding routes, each at 360, 768 and 1280 px in three themes for both projects. The Playwright comparator found 261 changed desktop references and 261 missing tablet references. The two independent sets of captures were within 1% for every pair. The largest difference was 0.208% at /admin/legacy-access. This does not grant baseline approval.

A separate production build at `fc63c5029a9436b4f652ce004605132cfc11aae3` produced pixel-identical /admin/control images in every theme and at every visual-suite width (nine of nine). This establishes that the first failure predates this change. It does not establish that all later differences are intentional.

With the initial production build, a separate read-only regression against the 522 proposed screenshots passed all three theme tests per project. It used the existing visual spec and one-percent threshold, pointed the snapshot path at the candidate directory and disabled updates. Desktop took 10.7 minutes and tablet 10.8 minutes.

The image-only commit `db51897c401722d78f6bd6a3fb152006466f56f9` in [PR #167](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167) contains the proposed references. A fresh local run of `e2e/a0-visual.spec.js` read the tracked PNGs with `--update-snapshots=none`. All six tests passed. Desktop took 11.7 minutes and tablet took 11.9 minutes. The table above combines these results with the other browser checks and retries.

### Verification after the CI fixes

The production build on `704b9742a` passed at 226.0 KB gzip for the first download, with a 350 KB budget. The 49 focused tests and all 26 local regression stages passed. The regression command used `--skip-e2e --skip unit-api`. The official visual spec ran separately with snapshot updates disabled. All six theme tests passed again, covering 522 comparisons in 11.0 minutes on desktop and 11.2 minutes on tablet. The review archive matches the 522 proposed files on this commit and 261 original files on `fc63c5029` byte for byte.

[GitHub Actions run 49673499164](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49673499164) passed all four unit shards, integration threads, the client build, PostgreSQL, object storage, security, the combined static checks and verify. GitHub reported dependency review unavailable. The earlier page audit and translation failures cleared without changing the thresholds.

The repeated 180-view sweep on the same build covered all 30 routes in three languages at 360 and 820 px. It found no page overflow, clipped measured text, undersized measured targets or uncaught page errors. Only Welcome returned HTTP 403 responses for shell services before role assignment. All 72 tab positions and 18 action bars cleared their checks after scrolling.

The 360 px Authentication Policy bar still passed behind the phone navigation on entry in English and Hindi. A further check made a local draft on a disposable fixture, tabbed to both actions and checked pointer access without submitting. Both actions measured 318 × 44 px in each language and cleared the navigation by at least 194 px when focused. Discarding the draft disabled the discard action again.

A fresh Fast 3G measurement used the same two routes and conditions as above. All six cold visits succeeded without HTTP or page errors. Times are in milliseconds. The longest task across these runs took 138 ms.

| Route | Run | Bytes | Boot shell | Paint | Loading placeholder | Heading | Ready | Longest task |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| /admin/support | 1 | 876548 | 994 | 1036 | 2839 | 3733 | 3914 | 102 |
| /admin/support | 2 | 876228 | 1074 | 1096 | 2873 | 3880 | 4111 | 138 |
| /admin/support | 3 | 876226 | 957 | 980 | 2786 | 3660 | 3850 | 96 |
| /admin/support | Median | 876228 | 994 | 1036 | 2839 | 3733 | 3914 | 102 |
| /help | 1 | 866354 | 977 | 996 | 2671 | 4235 | 4235 | 83 |
| /help | 2 | 866353 | 978 | 996 | 2690 | 4322 | 4322 | 79 |
| /help | 3 | 866356 | 938 | 964 | 2630 | 4209 | 4209 | 55 |
| /help | Median | 866354 | 977 | 996 | 2671 | 4235 | 4235 | 79 |

### Carry over

- The PR is ready for review. An independent reviewer must check the 522 references and record approval on GitHub before merge. Follow §3 of `docs/erp/E2E_EVIDENCE.md`.
- CI shard 4 originally failed. Locally the P629 vendor invoice test expected the Indian business date but SQLite inserted a real UTC creation time. The fixture now sets that timestamp explicitly and retains the original export, date, age and permission assertions. All three cases passed in each of five runs including both fixed CI dates and the India–UTC date boundary.
- All four unit shards passed on `463eccee4`. Commit `704b9742a` refreshed the generated page audit, reused existing Settings and date labels and kept 30 required abbreviations in Latin script across Hindi and Telugu.
- Check the current CI results and the repository's Dependency graph setting. The initial dependency review reported that the service was unavailable. No dependencies changed.

### PR #167 verification on 16 December 2026

The [current PR](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167) points to `78adefb8cdaa6113e2b29e4801051b8ef78492bc`. Its base was `fc63c5029a9436b4f652ce004605132cfc11aae3`. Only HANDOFF.md and NOTES-ui.md changed between the earlier verified build at `704b9742a` and this PR head. The later Prompt 17 work at `0125bb8cf` was excluded from these checks.

- [GitHub Actions run 49679148009, attempt 2](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49679148009/attempts/2) reported 11 passes, one failure and nine skips. All four unit shards, combined static checks and coverage, API integration, client build, PostgreSQL, object storage and ClamAV, security and verify passed. The ordinary PR workflow skipped its long-running jobs, including hosted E2E. The overall run failed. GitHub listed four coverage artifacts and the unit regression report. The storage host rejected report and job-log downloads with HTTP 403, so verification used the GitHub job and step results and fresh local runs.
- [Dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49679148009/job/153039888828) reported an unsupported repository on both attempts. GitHub returned zero indexed manifests and HTTP 403 for dependency comparison. Git showed identical npm manifests and locks for the root and both mobile clients at the base and the PR head. A separate root `npm audit --audit-level=high` passed with one moderate [semver advisory](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) through sharp and no high or critical findings.
- A disposable checkout of the PR head passed all 25 stages selected by `npm run erp:regression -- --skip-e2e --skip unit-api,coverage-gate`. This included lint, type checking, migrations, schema, API and route checks, translation checks, secret scan and a fresh cross-company probe. All 28 focused tests passed across bill-p626, i18n-api, i18n-lint, i18n-words, links-p759-scope, shell-p757-scope and table-controls.
- The separate build, PWA and bundle regression stages passed. The regression harness sets `NODE_ENV=test` and measured 290.4 KB gzip. A separate `NODE_ENV=production` build and budget run measured 226.0 KB gzip against the 350 KB limit, with a largest chunk of 171.7 KB.
- Matched every PNG in the proposed diff to the PR's per-image list. Verified 522 unique route, width, theme and project combinations across 29 routes. The proposal contains 261 changed desktop references and 261 new tablet references. The local review ZIP includes those images, 261 originals, a comparison viewer and a CSV with SHA-256 hashes. Its controls were tested over loopback HTTP. The Welcome onboarding route has separate coverage in the earlier authenticated sweep.
- An additional 21 files covering access, IAM, admin, authorization, security, segregation of duties and users passed 135 tests. Together the two targeted Node runs passed 163 tests with zero skips, cancellations or failures. These were targeted runs. The four full unit shards were checked on GitHub.
- All six official visual tests passed on the exact PR head with `--update-snapshots=none`. Desktop and tablet each compared 29 routes at 360, 768 and 1280 px in light, dark and high contrast. All 522 comparisons passed at the existing tolerance. The isolated checkout was clean afterwards. Local evidence is in `/workspace/PR167-verification.zip` and `/workspace/PR167-visual-review.zip`.

### Carry over after the December 16 checks

- PR #167 remains open with zero submitted reviews. GitHub lists only the PR author as a collaborator and CODEOWNER. A second design or module owner needs to approve the three image sets and the approved commit must be recorded under the project’s visual review procedure. Preserve the existing verification thresholds.
- The repository owner needs to restore Dependency graph indexing and rerun the failed GitHub check. Confirm all required checks and the independent approval on the current head before merging. The previous 360 px Authentication Policy navigation observation remains documented above.
- Prompt 17 is preserved in the parent checkpoint, including the unresolved Holidays field scope issue. Resume only after the Prompt 16 merge is verified. Recover the two missing briefs and follow the remaining verification steps in HANDOFF.md. Prompt 18 is queued.

## Prompt 17 · Company set-up, messages and policies · 16 December 2026

The Prompt 16 merge was verified on GitHub at `36aba2fc20739cf9463409962118a8a307de8dbc`. The user approved two exceptions on PR #167 only. The 44 Prompt 17 routes and 46 mapped specs come from reports/ui-coverage.md. Work resumed on `resume/ui-light-17-post167` with the existing shared controls and all partial changes from the checkpoint.

### Tables that need server sort

Leave pages and capped subsets in server order unless their endpoint already supports sort or search. This includes the audit trail, security events, financial years, jobs, event log, integration log, dead letters, file records, sample documents, sample bills, formula register, announcement and instruction lists, pending acknowledgements, policy register and drafts. Keep history limits, ranked summaries, calculations, trace order and editable controls intact. The event bus returns only the ten busiest types, so their server ranking is preserved. The separate full catalogue contains 929 entries in the fixture. Search and sort apply to the entire catalogue before the shared 100-row window.

### Checks in progress

- The first build passed lint, type checking, secret scan, both i18n checks, production build and bundle budget. The initial download was 226.2 KB gzip against 350 KB. The generated UI page audit matched.
- Reviewed 44 routes at each of 1280, 820 and 360 px from the main tree. The second responsive sweep checked 264 combinations of 44 routes, three languages and two widths. All opened with the requested language and a heading, without page errors or horizontal page overflow. The automated probe found no remaining undersized visible controls or overflowing labels in the states tested. It checks the enclosing label for labelled inputs. A native-language editorial review is still advisable.
- A shared E2E run recorded a Data Health failure on synthetic cross-company references. All 12 cases passed separately on each of three clean fixture databases. A desktop timeout with an expanded record picker led to a scrollable conversation above the details panel. The new table tools required exact locators for sort menus, catalogue search and the formula register. The revised Messages, offline queue, operation catalogue and two holiday scenarios passed on desktop, tablet and phone. All nine desktop formula and operations cases passed. The Safety Number, new conversation and policy editor target-size regressions passed their focused reruns.
- Initial Fast 3G tests used a cold 360 × 740 Chromium context, cache and service workers disabled, 150 ms latency, 1.6 Mbps down and 750 kbps up. Architecture and Scheduled Jobs had the highest DOM counts. On a busy runner the skeleton / first table times were 2.30 / 5.97 s and 2.20 / 3.88 s respectively. A 993 ms long task on Architecture prompted rendering the guide in sections. These measurements include shell boot.

### Verification update

- Checked the registry and the coverage matrix against the 44 route paths. All opened. Reviewed the 132 before and 132 after captures as contact sheets. A normal full-page capture timed out on the 210,000 px Architecture page. Its evidence uses overlapping Chromium captures of the same page. The long guide now renders in sections outside fenced code blocks.
- Repeated the language and sizing sweep on the final UI build. All 264 page, width and language combinations passed. The 1,345 core, 736 messaging and 380 policy keys have nonempty Hindi and Telugu translations with matching placeholders. This does not assess translation quality or cover every dynamic value and dialog. The application-wide gates report Hindi 100% and Telugu 48.3% of 38,374 keys.
- All 755 eligible routes passed the phone crawl. The manual capture ran on desktop with no prior fixture baseline. The light 360 px accessibility report contains 44 pages with zero axe violations and zero horizontal overflow. Its separate raw geometry check flags 39 small native controls inside larger labels and 149 input fonts under 16 px. The clickable labels passed the 44 px check. Keep these distinctions when reviewing the evidence.
- The first functional runs found 10 desktop, 2 tablet and 15 mobile failures. Calculations and Numbering tests had created records against nonexistent companies. Updated them to use isolated company fixtures and set the financial-year approver identity before each navigation. The integrity assertion still requires zero failures. Phone tests now open secondary actions through the shared header. The chat checks wait for the initial thread load before going offline and exercise both automatic and keyboard paging. A File Storage retry had one transient contrast finding, followed by five clean phone reruns. The diagnostic trace export now checks the selected trace's actual HTTP response because event processing can append spans between requests. It passed twice on each device.
- All 25 additional regression stages passed, including migration checks and cross-company probes. Unit and browser suites run separately. The source coverage gate targets server and scripts files, neither of which changed. All 28 focused Node cases passed on the updated source.

### Carry over

Finish the full Node run, device reruns and fresh visual comparisons. Repeat the Fast 3G probe at lower load. Publish the route and image lists with the verification results. Obtain independent visual review before merge. Do not begin Prompt 18 until Prompt 17 is verified.

### Pause at 02:41 UTC on 16 December

All local jobs were stopped on request. The full Node suite reported 1,665 passed, 8 skipped and 125 cancelled. The latest desktop functional run had 141 passes, one trace failure fixed in a separate rerun, one interruption and 20 unrun cases. The queued tablet and mobile repeats have not run. Desktop light and dark passed against the proposed images. High contrast was interrupted and tablet comparison remains pending. The proposed PNG commit is `f9d939a10a127a242dcd43f83bea52c85a9dab07`. No reviewer has signed off.

On a busy runner after progressive guide rendering, cold Fast 3G at 360 × 740 gave Architecture skeleton / heading / first table at 2.348 / 3.352 / 6.558 s, longest task 181 ms. Scheduled Jobs measured 2.205 / 3.207 / 3.953 s, longest task 322 ms. These include boot time. Long tasks remain. Repeat with lower load before judging responsiveness.

### Carry over

Restart the incomplete suites from the new checkpoint using HANDOFF.md. Recheck the 39 native controls with larger labels and 149 text input font advisories. Review any repeat contrast or offline delivery failures, record final coverage, repeat speed checks and obtain independent baseline approval. Keep Prompt 18 on hold.

### Resumed verification · 16 December 2026 UTC

Started from the verified GitHub checkpoint `dac34c74b0934e12bb6e89450200922eef39cd5e`. The prior implementation, [PNG inventory](docs/erp/COMPLETION/UI-LIGHT-17-images.csv) and all 792 proposals are unchanged. See [the review record](docs/erp/COMPLETION/UI-LIGHT-17.md). Second-person review remains open.

- Under `src/client/modules/core/pages/`, `setup.css` applies the 16 px body token to phone text fields and selectors. `SchedulesPage.css` and `architecture-page.css` let the browser defer offscreen layout on screen. Print remains expanded. A phone deep link to 8. Health and repeated jumps to middle, last and first sections and scheduled jobs landed on visible targets. All 124 job rows remained available.
- Moved feedback text into 62 additional keys in each of `src/shared/i18n/locales/{en,hi,te}/core.js`. Changed the corresponding core Page.jsx files for Approvals, AuditExplorer, CompanySettings, ConnectorConfig, Connectors, DeadLetters, FileSettings, FinancialYears, Flags, FormulaRegistry, Jobs, Numbering, OperationsHealth, Operations, Parameters, RouteRegistry, SampleBills, SampleDocuments and Schedules. The catalogue check rendered all 186 strings with substitutions and confirmed all prior entries unchanged. Native-language editorial review is still advisable.
- CSS candidate layout probe at 360 and 820 px in English, Hindi and Telugu passed 264/264 after one Telugu Sample Documents timeout was rerun. No horizontal page overflow, unresolved small targets, phone text fields below 16 px, clipped controls or bottom-bar collisions were detected in these states. All 39 small native controls in the English phone sweep had linked labels measuring at least 44 × 44 px. This probe counted the labels separately without changing the repository's audit.
- Lint, typecheck, secret scan, 5,333-route check, both i18n checks, UI audit, production build and bundle budget passed on the updated source. Initial download was 226.2 KB gzip, largest script 171.7 KB. The checkpoint passed the four GitHub unit shards and merged unit/API/static job. Its local tablet comparisons passed all 396 references. Desktop functional results were 161 passed, one skipped and one connection reset in the Licence Register flag fixture. A short diagnostic screenshot run also timed out on Security Routes. Use the official visual run for the verdict.

#### Fast 3G and load smoke

Cold Chromium, 360 × 740, 150 ms latency, 1.6 Mbps down, 750 kbps up, disabled cache and service workers. Each number is a median of three independent navigations in milliseconds, including application boot. Ready means a table is mounted and the main busy state and skeleton have cleared. It does not imply every offscreen item has been painted. Longest task covers the observed window and includes shared shell work.

| Page and build | Boot shell | Skeleton | Heading | First table | Ready | Longest task |
|---|---:|---:|---:|---:|---:|---:|
| Architecture · checkpoint | 1110 | 2239 | 3217 | 4829 | 6732 | 228 |
| Architecture · updated | 992 | 2342 | 3341 | 4887 | 5208 | 101 |
| Scheduled Jobs · checkpoint | 987 | 2154 | 3288 | 3778 | 3778 | 121 |
| Scheduled Jobs · updated | 974 | 2182 | 3160 | 3670 | 3670 | 64 |

The guide became ready earlier, though its skeleton and first table were slightly later. The schedule improvement was modest. All twelve visits returned without observed API or page errors. Long tasks over 50 ms persisted. This sample cannot establish a freeze-free experience.

The local CI smoke profile had no journey errors but missed p95 for navigation (928.11 ms against 300) and punch-in (994.30 ms against 800). A separate run on main at `36aba2fc2` missed seven targets including navigation (1022.14 ms). These are API load tests, separate from the browser measurements. GitHub's checkpoint smoke verdict also failed. Its artifact download returned 403, so the individual CI measurements are unknown. No budgets, validation, server logic, data or baselines were changed.

### Carry over

Finish device suites, page and accessibility checks, visual comparisons, before/after inspection and coverage. Investigate the clock and E2E failures on GitHub and recheck the smoke verdict. Obtain independent visual approval and record it before merge. Prompt 18 remains on hold.

### Visual and functional verification · 04:34 UTC

- The high-contrast desktop Connectors mismatch reproduced twice at 1280 px. The shared toolbar value of 48 px and setup minimum of 44 px conflicted. `src/client/modules/core/pages/ConnectorsPage.css` now uses the large target token on wide screens with a fine pointer and the standard target on touch layouts. Both device profiles passed focused comparisons at all three widths. The complete updated build then passed **396 desktop and 396 tablet comparisons** in 20.5 and 20.7 minutes respectively. The mobile project skips the three scenarios by design. The spec itself uses 360, 768 and 1280 px. No masks, test assertions, tolerances, PNGs or CSV rows changed.
- The initial unmasked after run captured all 132 pages. Chromium left distant deferred sections blank in the full-page guide. Eagerly drawing the whole guide in a single bitmap timed out. `e2e/ui-shots.spec.js` now saves the normal Architecture viewport plus overlapping sections at the original width under `admin-architecture/`, checking that scrolling advances. For Scheduled Jobs it expands the deferred cards during the full-page capture. The updated tool passed all nine reruns of Architecture, Scheduled Jobs and Connectors. The guide reached the bottom in 24 desktop, 29 tablet and 57 phone sections.
- Rebuilt `36aba2fc2` for the before images. The original helper captured 127 pages. Recovered all three guide screens and the desktop and tablet Parameters screens using normal viewports and overlapping sections after five timeouts. Reviewed the 132 before/after pairs as contact sheets at 1280, 820 and 360 px. The three guide first screens matched. Other pairs included differences in tables, section links, actions, empty states and live counts. Compared the code and inspected the contact sheets for all 792 reference proposals. Independent 100% review remains mandatory.
- All 44 routes passed the desktop and tablet checklist projects and manual screen capture. Axe at 360 px returned 44 headings, zero violations, zero horizontal overflow and zero inputs below 16 px. The 39 raw native target advisories match the labelled controls measured earlier. The 149 input advisories are gone.
- The combined functional groups reported 161 passed, one skipped and one timeout on tablet, 144 passed, 18 skipped and one timeout on mobile. The Route Registry self-test calls thousands of API routes. It passed unchanged on both profiles in separate runs after reducing competing workload. The phone needed a second retry. The original 60-second assertion remains. Final static checks passed again.

### Carry over

Finish the 755-route crawl and desktop rerun. Check the latest PR jobs and the full run. GitHub reports that dependency review is unsupported. Both fixed-clock jobs, performance smoke and E2E shards 1, 4, 6 and 7 also failed on main. Do not assume identical root causes without logs. Keep the independent visual review and merge on hold until their requirements are met.

### Browser follow-up · 05:24 UTC

The phone crawl passed all 755 registered pages in 29.2 minutes with no reported findings. The desktop repeat passed Licence Register. The only failure among 163 desktop cases was an ambiguous locator when the Data Health skeleton and the result were both live status regions (161 passed, one skipped). In `e2e/data-health.spec.js`, the run assertions now identify the status with the existing notice class. This preserves the pending, completion and integrity assertions. All 12 Data Health cases passed separately on each device profile with fresh fixtures, 36 total. A combined desktop repeat is running.

The updated PR jobs at `497fbb348` passed 11 checks, including security and verify. Dependency review failed again. Full CI on this revision is separate and still in progress. The checkpoint run finished with 14 passes, 8 failures including verify, 4 cancellations and 3 skips, matching the main run counts. Individual failure logs are not available here.

### Carry over

Check the last desktop repeat and newest CI results. Keep Prompt 18 blocked until the regression gates and second-person visual review are complete.

### Prompt 17 checkpoint · 16 December 2026 · 05:40 UTC

The [PR](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) contains the source and test changes described above through `73479349e4b6eea5edafacc821306989676f2062`. Branch `checkpoint/ui-light-17-20261216-0533` adds the final local results to HANDOFF.md, NOTES-ui.md and [UI-LIGHT-17.md](docs/erp/COMPLETION/UI-LIGHT-17.md). All 44 Prompt 17 routes are checked in the ignored coverage report. No baseline, inventory, workflow, API, validation, schema, server or dependency changes were made in this resumption.

| Functional group | Passed | Skipped | Failed in group | Subsequent evidence |
|---|---:|---:|---:|---|
| Desktop after locator fix | 162 | 1 | 0 | All 12 Data Health cases passed in this run |
| Tablet before locator fix | 161 | 1 | 1 | Route Registry passed separately |
| Phone before locator fix | 144 | 18 | 1 | Route Registry passed on the second isolated repeat |

The two isolated passes used the same 60-second assertion. All 36 Data Health tests passed separately on the fixed spec. These results span distinct runs. Of 46 mapped specs, 41 were in the functional group. The other five covered page checks, manual captures, axe, the mobile crawl and visual comparisons. The local Chromium setup allowed 180 seconds for startup and general tests, 40 seconds for actions and 45 seconds for generic expectations. The optional screenshot cases were enabled. The normal CI unit shards passed on the application revision. A clean final local monolithic Node pass is unconfirmed. The fixed-date jobs ran `npm test` and failed.

- [PR checks at `73479349e`](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49726134752) · 9 passed, 1 failed, 7 skipped, 1 running. GitHub reports that dependency review is unsupported. The two earlier PR runs [49710527923](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49710527923) and [49719440785](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49719440785) each passed 11 jobs, including verify, with the same failed dependency check and nine skips.
- [Full CI at `497fbb348`](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49719472827) · 14 passed, 6 failed, 1 skipped, 5 running. This run includes the final application source and predates the Data Health locator fix. All four normal unit shards and the aggregate unit/API/static job passed. Performance smoke, the 2026-11-15 and 2027-03-31 unit runs and E2E shards 1, 4 and 7 failed. The original [checkpoint](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49705973054) and [main](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49693745327) each had 14 passes, eight failures including verify, four cancellations and three skips. Both failed the two fixed dates, smoke and shards 1, 4, 6 and 7. Log and artifact downloads returned HTTP 403. Similar outcomes alone do not establish the same root cause.

### Carry over

1. Inspect the linked runs again. Any active GitHub jobs can finish independently. Obtain access to the failed job logs and artifacts, compare failures on main and the PR, and reproduce them on isolated fixtures. The repository administrator needs to check [Dependency graph and eligibility](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Keep required checks enabled.
2. Follow the [setup commands in HANDOFF.md](HANDOFF.md#setup-and-next-steps) in a clean worktree. Repeat the UI suites after changes and run full CI on the final head, including fixed dates and load smoke. Do not change server logic, budgets or visual masks to obtain a pass.
3. Have a second person review all 792 proposals at 100% and approve the reviewed commit on GitHub. Record the review URL, reviewer and commit in the review record. Only merge when the required checks and independent approval are in place. Keep Prompt 18 on hold.

## Prompt 17 · Reconciled local verification · 16 December 2026

Recovered the requested 02:41 checkpoint and incorporated its later 05:50 descendant without rewriting either branch. The [handoff](HANDOFF.md) lists the changed files and run commands. Client revision `a09a31fa7dd482f29359fe34fba397dfdfc3bac3` includes the last File Storage correction. No change to server logic, data, authorizations, workflow or exported values.

### Local evidence

- Lint, typecheck, migrations, schema, golden output, secret scan and cross-company isolation passed in 25 regression stages. The UI audit and both translation checks passed. The last production build measured 226.2 KB gzip against 350 KB. The largest script was 171.7 KB gzip. An i18n-only coverage run passed all 11 tests and the normal changed-file gate reported 100% line coverage on the 13 eligible locale files. This measures loaded catalogue lines, not language quality or React coverage.
- The supplied checkout passed 2,369 Node cases with 17 service skips. Separate runs with PostgreSQL 17 and with MinIO and ClamAV passed 15 and 20 cases respectively, including the skipped scenarios. The available MinIO build was dated 2025-05-24 and differs from the CI pin. No production secrets or live databases were used.
- The integrated run with concurrent jobs had 2,368 passes, one failure and 17 skips. The 100,000-alert query took 786 ms against its 500 ms threshold. All four control tower cases passed separately and the final isolated full run on `a09a31fa7` passed 2,369 with 17 skips, zero failures and zero cancellations in 1,870.6 seconds. No timing threshold changed.
- Both targeted fixed-date groups passed 84/84. The two messaging files also passed 9/9 each under the normal clock, 2026-11-15 and 2027-03-31. One case overlaps the 84. The November group initially failed membership search, then the unchanged 500 ms Tally timing check under load. Tally passed in isolation and the full focused rerun passed. A second search test failed on both dates and call expiry failed in March before the SQLite clock fixture correction. These are local reproductions. The exact causes in the hosted full runs remain unknown.
- Checked the presence and interpolation parameters of 2,527 core, msg and pol keys across English, Hindi and Telugu. All 264 layout combinations had the expected route and language, a heading, no error or denial state, no detected horizontal overflow, undersized targets, unlabelled clipping or script errors. At 360 px the 44-route scan reported zero axe violations and zero undersized input text findings, down from 149 in the earlier capture. Each of the 39 small native checkboxes had an associated clickable label at least 44 × 44 px. This does not certify native-language wording or every possible data value.
- The [test matrix](docs/erp/COMPLETION/UI-LIGHT-17-shard-coverage.csv) matches by project, spec, source location and full title. It covers all eight shard assignments, resolving the two role cases at line 79 of the numbering spec. These are local results for the mapped specs. CI covers more routes. The registry crawl test ran once as designed on mobile and passed its 100% coverage assertion. That assertion alone does not imply that every route has zero findings.

| Project | Functional passes / skips | Shared sweeps passes / skips | Visual tests passes / skips | PNG comparisons |
|---|---:|---:|---:|---:|
| Desktop | 162 / 1 | 3 / 2 | 3 / 0 | 396 |
| Tablet | 162 / 1 | 2 / 3 | 3 / 0 | 396 |
| Mobile | 145 / 18 | 3 / 2 | 0 / 3 | Included at 360 px above |

All 44 routes are ticked in the local generated coverage file and the [tracked record](docs/erp/COMPLETION/UI-LIGHT-17.md). Reviewed the unmasked overview sheets and saved 132 before/after pairs, with overlapping segments for the tallest guide. All 792 proposed hashes matched. The first desktop high-contrast comparison on the earlier branch found a Connectors difference. The integrated toolbar fix passed with the original references. Separate runs avoided duplicated visual company codes across profiles. A combined focused run returned VERSION_CONFLICT during tablet setup, then both projects passed in fresh databases. No change to masks or tolerances.

The initial integrated mobile flow passed 144 cases and skipped 18 with one File Storage contrast failure. In the retry dialog the foreground changed immediately while the background was still fading. Scoped the transition to scale on that submit button only. Three fresh samples showed the enabled background was stable. All nine File Storage cases, all 18 route comparisons, three exact unmasked PNG matches and the complete 145-pass phone rerun succeeded. The table combines the wider pre-correction checks with these reruns.

### Mobile performance

Chromium at 360 × 740, empty cache, no service worker, 150 ms latency, 1.6 Mbps down, 0.75 Mbps up and no CPU throttle. Values in ms since navigation, rounded. The initial column is one run of the supplied checkpoint. The remaining columns use three fresh runs on the final build without competing tests. The table measurement records the first visible body row after the loading indicator clears. Background traffic continues afterwards.

| Page | Initial table | Skeleton | Heading | First table | Longest observed task |
|---|---:|---:|---:|---:|---:|
| Architecture | 6128 | 2219 | 3165 | 5239 | 78 |
| Scheduled Jobs | 3586 | 2095 | 3070 | 3592 | None ≥50 |

Median first table times under concurrent test load were 5382 and 3676 ms, with peaks of 299 and 202 ms for individual tasks. The isolated measurements showed a faster first table on Architecture and a similar time for Scheduled Jobs. The runs are limited samples with different background loads. Neither establishes instantaneous loading. The first skeleton still takes about two seconds from a cold navigation, and Architecture still has long tasks. Retained the existing progressive sections and content visibility. Further profiling of shell startup and guide rendering would be needed to claim immediate feedback or uninterrupted rendering.

### Carry over

- [PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) requires successful checks and independent visual approval. Its [previous full run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49729620026) at `73479349e` ended with 15 passes, 8 failures, 4 cancellations and 2 skips. Failures were both clock jobs, E2E shards 1/4/6/7, dependency review and verify. Shards 2/3/5/8 were cancelled around the two-hour limit. Inspect the latest head before using any remote outcome.
- GitHub reported unsupported dependency review. A repository administrator needs to check [dependency graph availability and settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). The Cloud network denied GitHub Actions log downloads from the Azure blob host. Obtain the failed logs or approved access to their download destination. Compare to main, reproduce the actual failing cases, resolve them and rerun the checks. Do not change thresholds, workflows or approvals to make a red gate appear green.
- Another person must inspect the 792 proposals at 100% in light, dark and high contrast. Record the reviewer, reviewed commit and GitHub approval URL in the visual record. The prior exception for Prompt 16 does not apply. No merge and no Prompt 18 until all outstanding gates are satisfied.

### Checkpoint and live verification

[PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) is open at `b14c9a60c2f1b9748eb5f71af2f2826f98135fc7` on `resume/ui-light-17-dac34c74`. The remote head was verified after a fast-forward push. At 08:54 UTC on 16 December 2026, [full CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49754810615) showed 15 passes, one failure and 10 jobs in progress. The four unit shards, client build, CodeQL, security, container scan, DAST, deployment rehearsal, PostgreSQL, object storage and ClamAV, integration threads and performance smoke passed. The combined unit, API and static checks passed as well. Both fixed-date suites and all eight browser shards were running. GitHub runs them independently. The final verify result was still pending.

[Dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49754810615/job/153274873440) reported unsupported repository configuration. The comparison endpoint returned HTTP 403. The current log download was denied at productionresultssa11.blob.core.windows.net even after retrying outside the command sandbox. The job annotation was readable. GitHub listed only the PR author as collaborator and zero reviews. A second person must review the proposed images. No review or dependency exception has been applied.

Carry over the review, dependency configuration and outstanding job follow-up above. No local jobs remain. Resume from `checkpoint/ui-light-17-20261216-0854` on a new branch.

### Carry over · security review and final checkpoint

**PR #168 remains blocked.** At 08:55 UTC the full PR rollup had 15 successful checks, two failures and ten jobs in progress. The CI workflow's CodeQL execution passed, but the [separate CodeQL results check](https://github.com/sahaainfra/ERP_SAP-CLS/runs/153280263105) failed with three high-severity annotations. Dependency review is the other failure. No independent review was recorded.

Compared the exact annotated source lines at PR head `b14c9a60c2f1b9748eb5f71af2f2826f98135fc7` to main `36aba2fc20739cf9463409962118a8a307de8dbc`. All three lines also occur verbatim on main. That does not establish whether surrounding changes introduced a new data flow or whether an alert is safe to dismiss.

| File | PR line | Main line | Reported issue |
|---|---:|---:|---|
| src/client/modules/core/pages/SecuritySettingsPage.jsx | 119 | 115 | Only the first role separator is replaced |
| src/client/modules/core/pages/ui.jsx | 183 | 183 | DOM text reinterpreted as HTML at the shared link |
| tests/messaging-features.test.js | 317 | 314 | SHA-1 HMAC in the TURN protocol assertion |

Next, obtain the full alert paths from a maintainer with code-scanning access. This integration received HTTP 403 on the alert listing. Review each flow, resolve confirmed issues and repeat the affected tests and GitHub checks. Do not suppress alerts, weaken the protocol assertion or change security contracts to clear the gate. No product or test changes were made after these alerts appeared. The remaining time in the prompt would not cover another full local verification cycle.

The latest checkpoint for this pass is `checkpoint/ui-light-17-20261216-0855`. Its predecessor at `3a833c86708eb2db08b1b87f6abe9e676c11ac11` is preserved. This update adds the separate security check to the handoff.

## Prompt 17 PR #168 verification follow-up · 16 December 2026

**Merge remains gated.** This work continues from `checkpoint/ui-light-17-20261216-0855` at `ee0ed9e38fb0d2b2d11e5ddff23455eba57f0cb2`. No server, schema, migration, permission, API, dependency or baseline PNG changes in this follow-up. No Prompt 18 work.

- Replaced the single-separator replacement on Security Settings with a localized join in English, Hindi and Telugu. The shared Link uses app-link.js to accept same-origin HTTP(S) paths and render invalid destinations as text. The TURN regression uses a fixed protocol vector with an exact expiry and credential. All three earlier CodeQL annotations need a new hosted verdict.
- Aligned test-only SQLite timestamps and date filters with the CI clock. Fixed dated assignment and month-end fixtures, scoped contract, payroll, leave and project scenarios to their dated events, and removed an unbounded test loop that advanced December to month 13. Payroll now calculates elapsed calendar months across years. Fixtures keep the original validation and permission assertions.
- The initial financial year-end suite at `063c1df3e` had 2,353 passes, 18 failures and 17 service skips. The Sunday suite at `e059eb91e` had 2,364 passes, seven failures and 17 service skips. After corrections, all 87 tests in the 17-file follow-up passed on each of the two CI dates and the real clock. Assignment and period close also passed targeted reruns on all three clocks. The menu latency assertion failed under load once and passed unchanged on all three targeted runs. Use the full runs to determine release readiness.
- The local reproduction of the original mobile-heavy shard 7 had 404 passes, 14 failures and 155 skips. Fixed company-code reuse, menu visibility, navigation to a permitted page, localized/paginated parameter lookup, and selectors for two separate lists. Added GitHub Actions annotations to Playwright alongside its list report. No check was disabled. The Integration Log suite passed 9/9 after using the phone action menu.
- All 792 existing Prompt 17 image comparisons passed (44 routes × three themes × three widths × two projects). The existing mask rules still apply. The route and UI v3 runs produced eight passing checks across three profiles. Messages, Policies and Security Settings had 18 smoke passes. This is automated evidence. The independent full-size review is outstanding.

[Previous CI run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49754810615) at `b14c9a60c` finished with failures. Artifact and job-log downloads returned Forbidden, including on retry. No independent review was listed and only the author appeared as a collaborator. Dependency review reported unsupported configuration. A repository administrator must check [Dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and rerun dependency review. The browser session was signed out. Retain the full-ci label and require all checks and a second person's approval on the current commit before merging.

A reproducible keyboard regression affected the sample-request row-files dialog on all three viewports. Focus returned to the document body on Escape. A small UI-only change in `src/client/modules/ui/SampleRequestsPage.jsx` remembers the triggering row button and restores it after dismissal only if nothing else has taken focus. The original `P068 opens` test now passes on all three profiles. All other failing shard 7 cases passed focused reruns. Production build and bundle budget passed at 226.3 KB gzip. Full lint, typecheck and i18n and UI audits passed during this round, followed by focused lint, typecheck, hardcoded-text and UI checks after the dialog fix.

Next, inspect [PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) at the updated head and the fresh full-ci checks, including CodeQL results. The earlier handoff entries below are historical. Local full-suite results and the final GitHub status are pending at this milestone.

## Prompt 17 · PR #168 browser fixes · 16 December 2026

The goal is to complete and verify the light UI for all 44 company setup, messaging and policy routes. This round continues from the 08:55 checkpoint. The 12:04 checkpoint `fe668d5e90c0d1140e1890142152ee6f536a1393` is preserved. No change to the database, server, permissions, API, dependency versions or stored visual references. No merge or Prompt 18 work.

### Follow-up since the morning checkpoint

The CodeQL follow-up encoded local hrefs without double encoding, covered query preservation, escaped document numbers in test expressions and localized approval alternatives in English, Hindi and Telugu. The offline scanner uses an existing PNG fixture. Nine UI v3 node tests passed. Normal npm test at `d7886c406` passed 2,371 tests with 17 service skips and zero failures. All 87 targeted tests passed on the normal, Sunday and year-end clocks. The local performance smoke missed six thresholds under concurrent load and passed all 15 journeys when repeated alone. Hosted performance, PostgreSQL, object storage and ClamAV passed on `7e088df57`.

### Reproductions and corrections

- On [run 49786836406](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49786836406), the Sunday and year-end suites, service tests, performance smoke and both CodeQL checks passed at `7e088df57`. The browser failures below refer to that revision. Recheck all jobs on the next PR head.
- Shard 7 · `42832fd5a`. Confirmed the changes to inbox pagination and first-install offline readiness with an isolated rerun of the entire shard. 418 passed, 155 skipped, zero failed. The working tree guard passed. The isolated read/write/create scope probe found no cross-company leaks. 185 write and 19 create routes stopped at validation. Document type and unit conversion changes were installation-wide in that scratch database and still warrant review.
- Shard 4 · `b64c0e994`. Kept billing and governed-report fixture rows linked to real test parents. Two prior fixtures had inserted dangling references with foreign key enforcement off. Kept the Data Health assertion intact. Made report scroll regions keyboard accessible in SecurityPages and VariationPages. Corrected Scenario Builder, billing and register selectors. Routed the billing and contract audit outputs through e2e/output.js to avoid modifying reviewed captures. All nine targeted tablet checks passed, including both axe checks. The combined report and Data Health tests passed on all three profiles (12/12), with no failing checks in the separate integrity query.
- Shard 1 · `37def854d`. Allowed layout to settle before checking overflow, measured documentation table actions against the existing minimum tap target, used tomorrow in India for the payment promise, and asserted decoded filter values and accessible approval progress. Six desktop cases passed together. The first custom approval rerun pointed its browser at port 3100 while its fixtures used 3790. A temporary test copy pointed both at 3790 and passed the approval case on desktop, tablet and phone. No application port change.
- Full lint, typecheck, i18n coverage and hardcoded text checks, UI audit, secret scan, production build and bundle budget passed locally. The first download was 226.3 KB gzip. Translation baseline checks cover the entire product, where 48.4% of keys are translated in Telugu. See the earlier route-specific language and layout checks in the earlier entries.
- The three hosted AI Features screenshot failures also reproduced locally at 360 px. In a supplemental diagnostic with the original assertions collected across all widths, all nine actual PNGs from the working tree matched the actual PNGs from main `36aba2fc20739cf9463409962118a8a307de8dbc` byte for byte. All nine differed from the stored images (older shell and SYSADM versus SUPADM). These screenshots show an access refusal. The route is outside Prompt 17. Keep the existing comparisons and request design review of the older references before any replacement.
- Verified that all 792 images named in [the inventory](docs/erp/COMPLETION/UI-LIGHT-17-images.csv) match their proposed SHA-256 values and all 44 routes have 18 images. Automated comparison is separate from independent visual approval.

For the file list for this browser round run `git diff --name-status 7e088df57..47dfd60c4`. Use `git diff --name-status ee0ed9e38..HEAD` for the entire follow-up.

### Latest verification

- The clean tablet sequence through Data Health covered 69 files and 216 cases using a single worker on `b64c0e994`. 212 passed and four skipped. The final git cleanliness check passed. This sequence covers part of shard 4.
- On the build for `37def854d` the current 44-route file passed both desktop and tablet visual suites, three themes each at 360, 768 and 1280, for 792 comparisons. No mask, tolerance, screenshot or inventory changes. The A0 test skips the mobile project because it sets widths directly.
- Cold simulated Fast 3G on this build at 360 × 740, Chromium, no cache or service worker, 150 ms latency, 1.6 Mbps down, 750 kbps up, three visits per route. Six visits passed with no page or request errors. Median skeleton / heading / first table in ms was 2164 / 3079 / 5164 for Architecture and 2047 / 2982 / 3501 for Scheduled Jobs. Architecture still had a 238 ms task. Scheduled Jobs had no measured task of at least 50 ms. These are lab observations. Real devices can vary.
- All seven targeted scenarios on the default development and IAM ports together initially yielded 15 passes, four device skips and two HTTP 409 errors. Desktop and tablet shared company codes ARD and SCN-D. Commit `47dfd60c4` separates tablet company identifiers and scenario evidence. The same combined run then passed 17 applicable cases, including the approval link on all three profiles. Four existing project skips remained. The working tree check passed.

### Carry over

Keep [PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) open until all checks pass and a second person has inspected the 792 proposed screenshots at full size and approved the current commit. No independent approval was recorded at the last check. The [dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49786836406/job/153384216343) reported unsupported configuration. An administrator should check the [Dependency graph setting](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis), enable it if disabled and rerun the check. The connected browser is signed out. Neither a bot comment nor the separate Prompt 16 exception meets these requirements.

Use Node 24, npm 11 and Chrome. Run `npm ci --no-audit --no-fund`, then `npm run dev` (API 3000 and Vite 5173) or `NODE_ENV=production npm run build` for browser tests. Tests use disposable SQLite companies. See earlier setup notes for the local Chromium override. To repeat the scoped comparison, extract unique Route values from the inventory to a file, one per line, and set VISUAL_ROUTES_FILE to that path when running `npx playwright test e2e/a0-visual.spec.js --project=desktop --project=tablet --update-snapshots=none`. Use `gh pr checks 168` to find the failing jobs on the current head, then `npx playwright test --shard=N/8 --trace off --update-snapshots=none` with the failing number. Inspect `gh api repos/sahaainfra/ERP_SAP-CLS/check-runs/JOB_ID/annotations` when direct log downloads are unavailable. Recheck the full-ci results and approval before merging. Keep Prompt 18 on hold.

## Prompt 18 · Finance

Work started on 16 December 2026 at 13:33 UTC from `046fb63c262aeb17c8639f4a5df1086f51cfb480` on `ui-light-18-finance-046fb63c2`. GitHub had merged PR #168. The user authorized a separate finance branch with the remaining Prompt 17 review, dependency review configuration and performance issues recorded. That merge did not establish independent visual approval.

### Implementation

- Reviewed all 47 finance entries from the generated coverage report. Kept the shared headers, KPI components, state components, charts, forms and list reports. Reused the finance tab keyboard behavior and added the shared truncation component to tabs and long descriptive cells. Critical financial values, dates and document numbers stay whole.
- `FinanceTable.jsx` connects 26 complete collections to the shared table toolbar and sort headers. Independent dated records default to newest first, then amount where present. The original accounting totals stay attached to the report when the visible rows are filtered. A message explains the scope. A sticky footer on larger screens becomes the last card on a phone. Existing debit, credit, precision and money formatting are unchanged.
- Kept the editable dimension, category and proposal rows in their working order. Kept the payables ledger and receivables statement in running-balance order. The key/value summaries, mixed document and adjustment rows, board and grouped report structures keep their existing semantics.
- The accounts page links back to the chart when no account was chosen. A trial balance response indicating no financial year now keeps the date filters and retry available. A missing year is never presented as zero balances. The e-way bill edit form now returns focus to the remounted opener on cancellation.
- `masters.css` uses the 600 px layout boundary and token styles. Finance-specific additions are scoped under `.fin-view`. The chart builds ordered account/group indexes once per query. Category mapping reuses the option lists across editable rows.
- Added English, Hindi and Telugu text to the finance catalogues, including Telugu route headings in the finance-related namespaces. Existing untranslated Telugu copy still falls back to English. No service, API contract, schema, seed, posting rule, permission, route, dependency or font changed.

### Tables that need server sort

The account ledger uses pages of 100 rows and the chart change history is capped at 200. Both keep their existing filters and server order. Do not sort a subset locally. The 14 List Report declarations keep their existing endpoint, status and date options, saved views, URL state and backend ordering. There is no client-side reorder of a paged result.

### Verification

- Captured all 141 originals under `reports/ui-shots/18-before` before editing. Captured the same 47 routes at desktop, tablet and phone sizes under `18-after`. The local coverage report, screenshot directories and disposable databases are ignored.
- Supplemental browser test on all three projects posted a balanced voucher, searched by account and cleared the search, checked fixed report totals and followed the ledger link. Sorting in both directions was checked on desktop and tablet. Closing debit and credit remained ₹25,000.75. The mobile totals card cleared the dock.
- The repository glossary and hardcoded text checks passed. The initial Telugu glossary check detected missing UTR and GST qualifiers. Corrected both labels and reran the check.
- `e2e/a0-visual.spec.js` checks three widths inside each theme. The original desktop references show the previous shell. The first chart comparison differed at 360 px in each theme. The tablet project has no committed finance references. The mobile project skips by design. The default visual identity lacks finance access on the chart page, so those images do not establish the quality of a signed-in accountant's view. Keep comparison output separate from approved references until reviewed under `docs/erp/E2E_EVIDENCE.md` §3.
- Fresh browser run across all 47 routes at 360 and 820 px in English, Hindi and Telugu completed 282 checks. Every localized heading used the expected script. No page overflow, clipped numeric cells, unexpected page errors, undersized phone inputs or unresolved small standalone actions were detected in these fixtures. The probe checks rendered control geometry, the two longest visible action labels per page, and the bottom of each visible action bar relative to the dock. It cannot check every data-dependent dialog or certify translation quality.
- The journal form now brings a focused input back into view if the totals bar obscures it. A separate mobile run confirmed that the filled credit field cleared the bar, posted the journal and checked the ledger and trial balance.
- The initial desktop workflow run passed 65 of 67. The e-way vehicle edit cancellation passed after the focus fix. The optional finance master screenshot spec timed out while waiting for network inactivity on two different pages. The tablet suite exposed a related focus issue on cancellation of the depreciation prompt. A direct reference to the recreated button now restores focus after render.

### Pause results · 16 December 2026

The user requested a checkpoint at 15:18 UTC. See [HANDOFF.md](HANDOFF.md) for the branch, results, background CI and restart sequence. The 47 finance rows are marked in the local coverage report. The desktop page checklist passed. Tablet focus corrections passed a targeted rerun and all 67 mobile workflows passed. The original optional desktop and tablet screenshot tests still time out. The latest account submit guard built within budget and passed its delayed desktop probe. Tablet was interrupted and mobile did not run against the guard.

The Fast 3G probe used three cold Chromium contexts per page at 360 × 740, 150 ms latency, 1.6 Mbps down and 750 kbps up, with cache and service workers disabled. Times are medians in milliseconds since navigation except the last column, which shows the median longest task duration. The two largest pages were chosen by rendered DOM size. The after run shared four CPUs with other tests. No HTTP or page errors occurred in the twelve samples. The measurements do not establish instant skeletons or a freeze-free result.

| Page | Run | Shell | Skeleton | Content | Longest task |
| --- | --- | ---: | ---: | ---: | ---: |
| Category mapping | Before | 986 | 2499 | 3754 | 96 |
| Category mapping | After, under load | 1602 | 3922 | 6758 | 496 |
| Chart of accounts | Before | 987 | 2091 | 3324 | 100 |
| Chart of accounts | After, under load | 1324 | 3618 | 6025 | 508 |

### Carry over

Resume on a new branch from the verified checkpoint. Recheck account conflict reload with delayed and normal responses on all devices. Finish the interrupted sweeps, 149 remaining tablet visual captures and independent review of the full candidate set. Repeat Fast 3G measurements without competing jobs. Recheck Node, BI volume, screenshot and GitHub failures, the final build and the static gates. Do not merge or advance to the next prompt until verified.

### Prompt 18 resumption · 16 December 2026

The [finance verification report](docs/erp/COMPLETION/UI-LIGHT-18.md) supersedes the carry-over above. Working branch `resume/finance-18-20261216-1524` started from `e075bf443c653e72093b31a526825aafc7f41645`. The finance integrity correction was `9406bb90c84a4acb4a7868d9214f0e2e5fd6e5e3`. The subsequent Workers Register test update is `c0af975c94ff67205f71b145629c5e3e68426043`. Phone test navigation and the invoice filter width are in `b78e2ac86dac1c71cd16a3e76e0ddb46ce599177`. For the later documentation commit use `git rev-parse HEAD` and verify it against the working ref on origin.

- The two account reload paths passed across all three profiles. The telemetry-sensitive master screenshot check now uses page request tracking and font readiness. All 207 finance workflow executions passed before the final targeted corrections. The 44 px Posting Rules correction and signed cash-count integrity rule passed their targeted reruns. HSE test fixtures distinguish the native tablet from the 768 px nested scenario.
- All 846 candidate hashes are recorded. Every standard capture shows the SUPADM access refusal. Keep that permission check intact. Use the signed-in pairs to review actual screens. No independent approval has been obtained and the official references still fail or are missing. No approved PNG was overwritten.
- Signed-in comparisons cover 423 pairs. The [business inventory](docs/erp/COMPLETION/UI-LIGHT-18-business.csv) contains separate before/after hashes for every route, theme and profile. All 755 eligible registry pages passed the phone crawl. The service checks passed 15 PostgreSQL and 20 object storage and antivirus tests. The final production build, PWA and bundle gates passed at 226.8 KB gzip initial and 171.7 KB largest script. The Workers Register test now verifies the specific empty state and that clearing the search restores all five workers.
- Quiet Fast 3G median skeleton/content times were 2443/3589 ms for Category Mapping and 2153/3289 ms for Chart of Accounts. Both BI volume checks and the 15 local smoke checks passed. See the report for sample limits, exact files, performance methodology, regressions, service reruns and open hosted checks.

Local verification finished at 17:18 UTC. The final production build, PWA, bundle, secret and 26 regression checks passed. The last finance and Data Health run passed 99/99 across desktop, tablet and mobile. The full Node suite at `647794ac4` before the diagnostic had 2,371 passes, 17 service skips and no failures or cancellations. The skipped cases passed separately against disposable services. The corrected code passed 46 focused coverage tests and 65 additional related tests. No local worker or disposable service remains running.

Prompt 18 is still open. The stored visual comparison fails and tablet references are missing. All 846 SUPADM proposals show access refusals. The 423 signed-in pairs cover actual business screens. Neither set has independent approval. Review the latest hosted run on the working branch and resolve remaining failures. The earlier GitHub run had five failures at this checkpoint. Obtain the required named visual review, record the decision and rerun the official gates. Do not merge or start Prompt 19.

### Prompt 18 follow-up · 16 December 2026

The working branch `resume/finance-18-20261216-1524` now includes test and performance changes at `9b2bf85d18da4f4bbc7759d57f2df3a7cd6f74e8`. This follows the earlier checkpoint `62142805b31018226b59b0ee5d5859a5ff52d916`. The application code and stored reference images on this branch have stayed unchanged since the earlier verification.

- All three corrected smoke runs passed 16 journeys with no request errors. The original rotation skipped Daily Attendance. The corrected test uses the existing work date filter and fails if a month-end report is missing. Business-development setup honors bounded rate-limit waits. The production limits and test thresholds remain in force.
- In `e2e/field.spec.js` at `d5c90e371961f06298a537f2002bb083ff43e05d`, the photo test waits for page requests to finish and the input to attach, then confirms the browser went offline before selecting the file. The earlier 30 s mobile timeout while setting the file reproduced locally in a mixed run. An instrumented repeat passed. The new readiness checks preserve the timeout, offline error, retry, result and late-response assertions. Confirm the timing fix on hosted runners.
- The production build, installable app check, 226.8 KB gzip initial bundle, secret scan and 26 regression gates passed. All 29 targeted Node checks, 10 desktop business-development tests, three desktop administration tests and 24 mobile finance and Data Health tests passed. The combined mobile rerun passed all three affected cases. All 12 P057 scanner checks passed across the three profiles. These counts overlap.
- [Draft PR #169](https://github.com/sahaainfra/ERP_SAP-CLS/pull/169) on `review/finance-18-20261216` targets this working branch. The separate PNG proposal commit is `0e84626c7a5dce9ef9d9956d6164456d910bc8ed`. Its review branch head is `bb631b8ebfbaed2c88566746d6b25140c11e3f84`. All 846 unapproved SUPADM references and both images of each of the 423 signed-in pairs match the inventories. A fresh comparison against the PR files passed all 72 samples for Chart of Accounts, Trial Balance, Posting Rules and Category Mapping in both projects, three widths and three themes. The official stored comparison on the working branch remains red.
- [PR CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175) failed [dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175/job/153640208300). GitHub reported the feature unavailable and returned HTTP 403 on the comparison API. An administrator needs to check [Dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis), allow indexing and rerun the check (D-840). Full working-branch CI remains unverified. Keep the existing 1% threshold. The independent reviewer must inspect the images at 100%, name the reviewed groups in a GitHub approval and explain any exclusions. Record their decision in the [finance report](docs/erp/COMPLETION/UI-LIGHT-18.md). Do not merge or start Prompt 19.

## Prompt 19 · Project close-out and payroll · 16 December 2026

The new Prompt 19 request resumed work from the verified finance checkpoint `e075bf443c653e72093b31a526825aafc7f41645`. During verification, PR #170 merged. The working branch `ui-light-19-close-pay-e075bf443` fast-forwarded to `73fabd4e8b0045f4cb3259edfffebea69341a587` before the final build and workflow run. The earlier finance review history remains separate. No approval exception carries forward.

All 14 close and 15 payroll routes opened with test data. The generated, ignored `reports/ui-coverage.md` has 29 new ticks and retains 284 previous ones. A tick records page inspection. Check the results and carry-over below before release.

### Changes and decisions

- In `src/client/modules/close`, updated Commissioning, Handover, Dlp and Closure. Added `CloseTable.jsx` and `close.css`. Complete row sets use the shared TableTools, SortableTh and useTableControls. These cover system check sheets and test packs, handover items and assets, one period's complaints, closure checklist and retention details. The default order follows the response. Status chips use values present in the rows. The phone layout uses labelled cards.
- Checklist progress uses the whole checklist, including when a filter is active. Readiness, certificate and check-sheet rows use existing statuses. The API does not supply an assigned owner for each step. Automatic steps are labelled as such. Other steps show the recorded actor, requester or issuer with that person's actual role in the record, or indicate that no owner is listed. No assignment is inferred.
- In `src/client/modules/pay`, updated RunPages, SetupPages, StatPages, WagePages, SettlePages and payParts. Added `pay.css`. The existing cards, form fields, download actions, amount columns, tabs and steps use the shared light theme with mobile sizing and action clearance. Employee and component descriptions use Truncate. Amount formatting, validation, confirmation text, permissions, API requests, workflow transitions and storage are unchanged.
- Locale changes are in `src/shared/i18n/locales` under en/hi/te close, the Telugu entry point and Telugu pp, pr, ps, st and wr catalogues. Telugu still uses existing English fallback for some content. Business translations need native-speaker review.

### Tables that need server sort

Keep the existing server order, filters, counts and paging on capped or paged data. This includes commissioning systems, pack and certificate registers, handovers, client asset register, DLP periods, complaint register, closeouts, lessons and benchmarks. Several lists stop at 500 rows. Complaints stop at 1,000. Assets and the benchmark source can reach 2,000. The asset register pages by 25. Payroll assignment, payroll run and wage run lists also have paging. No new local sort of an incomplete result was added. There are no List Report instances or plain tables in the payroll module to retrofit.

### Review evidence

- The standard captures use the repository defaults. Feature-off and missing-ID states can hide the working page. A second set used the existing tnc, ho, dlp, cls, pay, wage and settle fixture worlds with appropriate roles, detail IDs and run IDs. The English images cover desktop, tablet and phone. Screens changed after the first pass were recaptured.
- [Layout results](docs/erp/COMPLETION/UI-LIGHT-19-layout.csv) cover 203 checks. All 29 pages ran in English, Hindi and Telugu at 360 and 820 px, plus English at 1280 px. No document overflow, clipped numeric cells, unresolved small standalone controls, horizontal clipping of unlabelled controls, small phone form text or page errors in the sampled states. All 33 observed action bars cleared the bottom navigation. The CSV records the two longest action labels sampled on each page, limited to 85 characters each. These checks do not cover every dialog, role or data value.
- Separate phone probes checked 66 labelled table cards. Search, reset, status chips and ascending and descending sorts worked on commissioning sheets, handover items and the closeout checklist. Progress stayed at 0/2, 1/10 and 5/12 respectively. Checks caught and corrected four 40 px action buttons. On tablets the short status labels now have space for the icon and word.
- All 15 payroll pages matched the checkpoint's ordered numeric text in the populated phone sample, comparing 1,097 numeric fragments including dates, identifiers and amounts. This is a display comparison with synthetic records. The source comparison found the same 81 amount calls, 294 field names, 62 link targets and 148 request/query calls. The existing row IDs and note labels are preserved in the reusable components.
- The scoped a0 visual test failed at payroll components at 360 px. In light, dark and high contrast the differences were 28,828, 12,602 and 17,398 pixels respectively. The actual images were byte-identical to the same run on the unmodified checkpoint. These show an access denial with a different shell and development role from the stored reference. Tablet has no saved payroll images and failed once per theme. The mobile project skips the spec because the spec sets its own three widths. No stored close-out baselines exist. Later snapshots were not reached. No baseline was changed or approved.
- The standard capture runs each passed 87/87. Comparing PNG hashes, 71 standard pairs and 78 populated pairs changed out of 87 each. The separate local review archive includes the English images, CSV, mobile accessibility output, numeric comparison and screenshot failures for review. The generated coverage report and unapproved PNGs are outside Git.

### Validation

- Passed lint, typecheck, secret scan, hardcoded-text check, i18n coverage, UI v3 page audit, production build and bundle budget. The final initial download was 226.9 KB gzip vs 226.8 KB before. Largest script 171.7 KB gzip. The language check reported Hindi 100% and Telugu 49.1% across the application.
- The four screen, page, UI and accessibility specs passed their applicable scoped cases (4 desktop, 3 tablet and 3 mobile, 5 project skips). The separate mobile crawl passed all 755 registered pages in 48.2 minutes. The initial 360 px report flagged two checkbox inputs within larger labels. After sizing the inputs, the repeat mobile sweep recorded 29 pages and zero axe violations, overflow, sub-44 px targets, small inputs or page errors.
- Updated the phone interactions in e2e/close-p705, close-p709, pay-p691 and pay-p696. On narrow screens, the close tests now open More before checking CSV export and the payroll tests dismiss the open drawer after checking navigation links. The export, role, menu and form assertions remain in place. Targeted ESLint passed on these tests. The three previously blocked CSV exports passed in the subsequent phone run.
- A repeat P714 desktop run timed out waiting for the saved lesson's local draft to disappear. The same test passed in the original desktop run. Four Node tests had failed when a session interruption stopped the suite after 502 passes. These covered helpdesk articles and three BI volume cases (control tower, execution and scenarios). This interrupted attempt has no final suite verdict.

### Final workflow run

The [per-case results](docs/erp/COMPLETION/UI-LIGHT-19-workflows.csv) cover all 13 scoped workflow specs. All 120 cases passed on the final build, including P714 on each device. Mobile took 11.5 minutes, tablet 10.9 and desktop 12.1. The earlier blocked exports, menu interactions and lesson draft cleanup passed without weakening assertions.

### Final Node run

The restarted `ERP_TEST_TIME_FACTOR=3 npm test` ran to completion in 79 minutes 17 seconds on the Prompt 19 source. Of 2,394 tests, 2,376 passed, 1 failed, 17 skipped and none were cancelled. All four earlier helpdesk and BI failures passed in this run. The 17 skips comprise five PostgreSQL, eight S3, three combined storage and ClamAV, and one ClamAV-only check. The local environment lacks PG_TEST_URL, S3_TEST_ENDPOINT and CLAMAV_TEST_HOST.

The only failure was the repository test-to-part mapping threshold in `tests/tst-catalogue.test.js:33`. The scanner test reproduced separately on unmodified main `73fabd4e8` and on implementation `a009578ec`. Both map 3,459 of 3,847 tests (89.91%) and require more than 90%. In an isolated copy, the two test files from PR #171 at `4d74c1d760857ff0932ec79b142541aa43668b34` raised the count to 3,464 (90.04%). A reduced fixture lacked `docs/erp/PROGRESS.csv`, so the separate coverage report failed there. Repeating with the full tracker passed all nine tests in tst-catalogue, cls-setup and perf-smoke-verdict. The proposal remains outside this branch. Its isolated result does not make the full run green.

### Cold Fast 3G

Three visits per page and build in fresh Chromium contexts, 360 × 740, cache and service workers disabled. Playwright/CDP used 150 ms latency, 1.6 Mbps down and 750 kbps up, without CPU throttling or competing test suites. Selected the largest populated mobile DOMs. Compliance had 538 descendants under main. Closure grew from 358 to 474 and handover from 287 to 487, so both close-out pages were measured. All times in ms are medians except the last column, which is the worst single task.

| Page | Build | Boot shell | Route skeleton | Heading | Ready | Longest task, median | Worst task |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Payroll compliance | Before | 1004 | 2598 | 3485 | 4543 | 158 | 184 |
| Payroll compliance | After | 1028 | 2614 | 3449 | 4309 | 80 | 94 |
| Project closure | Before | 1001 | 3231 | 4224 | 5101 | 89 | 468 |
| Project closure | After | 968 | 3165 | 4150 | 5074 | 116 | 205 |
| Handover | Before | 964 | 2718 | 3755 | 4474 | 82 | 135 |
| Handover | After | 960 | 2733 | 3738 | 4420 | 67 | 174 |

Ready means a heading and module content without a busy indicator or skeleton, measured from navigation. The shared boot shell appeared first. Route skeletons were not immediate. No stalled load occurred, but long tasks remained, up to 205 ms after. The small sample does not establish an improvement. The optional financial-links panel returned 404 on every closure visit in both builds. The existing client hides it when unavailable. No flag or API changed.

### PR 172 regression follow-up

17 December 2026. The [initial full run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49932527108) was on `e0d13b3a2`. It included #171's mapping fix and a lockfile-only upgrade of Vite and Rolldown. The catalogue, security and service jobs passed. The hosted browser failures and timeouts blocked verify.

| Area | Follow-up change |
| --- | --- |
| Shared lists | ListReport captures the visible search at export time, even during the 300 ms debounce. The same query is reused after token refresh. |
| List interactions | The user and role tests verify ascending and descending aria-sort on the column header. The guarantee register test operates the phone chips in the toolbar and checks sheet focus. |
| Test data | The award and rate-analysis seeds use separate company codes per browser project. Phone template selection opens More. The award scenario records an elapsed upload time. P725 checks a closed day and then exercises Today's report, including the IST cut-off. |
| Setup | The BD seed builder honors bounded Retry-After on 429 with the same identity and idempotency key. Normal business actions and expected denials still fail immediately. See tests/cls-setup.test.js. |
| Installation checks | The ITADM clean-installation assertion uses the real migrated in-memory API in its own worker. The other data-health checks continue on the shared API. |
| Audit probes | Eleven finance probes use the existing page request tracker before navigation. They wait for page requests and ignore continuous presence and notification traffic. The 30-minute probe limits are unchanged. |
| Task controls | MyTasksPage reserves the three permanent count tiles during loading. The previous layout moved the controls by 88 px on desktop and 176 px on a phone. |

No server code, migrations, permissions, business rules, workflow definitions, screenshot references or CI thresholds changed. To inspect the exact files run `git diff --name-status e0d13b3a2..HEAD`.

#### Local results before the follow-up push

- The clean production build used Vite 8.3.7. The preloaded Latin 400 font in index.html resolves to the same hashed WOFF2 file as the shell stylesheet. Bundle budget passed at 227.0 KB gzip, with 171.7 KB for the largest script. Lint, type checking and secret scanning passed.
- Two overlapping Node runs passed 10/10 (setup, catalogue and performance verdict) and 53/53 (UI, task, dashboard, list and catalogue tests). These are focused reruns, not a new complete Node suite.
- Across the focused Chromium reruns, 61 distinct test and device combinations passed on their last attempts, including 11 speed and breakpoint cases. The desktop copy of the phone-only breakpoint case was skipped as designed. The two previously timed-out probes took 2.4 minutes (P646 tablet) and 3.0 minutes (P671 phone) in the test body. The initial trial of the clean server timed out loading server modules through the test transformer. The native worker passed on all three projects. The storage and business logic remain unchanged.
- The earlier 120/120 Prompt 19 rerun on `e0d13b3a2` used the default repository assertions. Follow-up runs use the same Playwright local configuration on separate ports with disposable SQLite databases. Rebuild first, then run `PW_EXE=/usr/bin/chromium npx playwright test -c playwright.local.config.js --trace off e2e/ui-speed.spec.js --project=mobile --project=desktop`. Each route uses three cold visits. Run each project separately for `e2e/close-*.spec.js` and `e2e/pay-*.spec.js`.
- The speed suite on `03f99cd5d` measured zero overflow across 30 visits. The worst post-readiness shift for /tasks dropped from 0.01832 to 0.00179 on desktop and from 0.07155 to 0.00491 on mobile. Mobile /finance/dashboard measured 0.00000. Median first usable control times were 1,069 ms and 473 ms for tasks and 1,347 ms and 589 ms for finance, desktop and mobile respectively. These local measurements used no network throttling. The earlier Fast 3G results remain separate.
- The visual comparison sample covers nine combinations of width and theme for /ai/features plus the high-contrast header. The stored AI screen shows SYSADM and the current fixture shows SUPADM. Both show an access refusal with different navigation and typography. No screenshot was approved or overwritten. The sample does not cover all routes or verify authorized AI content.

### Carry over

- Compare the latest GitHub Actions results with the cited run. Retest surviving failures on disposable data, keeping the full suite enabled. Only merge after verify and security pass for the actual PR head.
- Compare and independently review the historical visual baselines under docs/erp/E2E_EVIDENCE.md §3. The screenshot gate remains red. Do not replace a baseline to silence the mismatch.
- Review the cold-start delay in the shared boot path and the remaining long tasks in a separate, appropriately scoped change. The module code cannot show a lazy route's skeleton before the shell and route load. Keep the earlier language and finance review tasks open.
