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
