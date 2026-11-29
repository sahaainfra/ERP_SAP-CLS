# PACK-28 handoff

Work stopped at the owner's usage-limit checkpoint. The implementation is based on main at `9289591e`. Its three changes are `51d38b6b` (respect consent withdrawal while GPS is pending), `6b2a3d1c` (test the attendance translation consumers), and `fa4de3d8` (use unique synthetic company codes in the workforce suite).

## Evidence at the checkpoint

- All 49 focused unit/API cases passed locally with Node 24.22.3 on Linux. The 20 focused browser cases passed across initial and retry runs. After correcting the company-code collision, the GPS withdrawal and DPR contractor cases passed on both desktop and mobile in one four-case run.
- The daily contractor report rendered 1,001 rows. Loading, empty, simulated errors and permission denial passed. The personal punch screen passed at nine widths across three language/theme pairs.
- Lint, typecheck, production build, routes and navigation passed. The non-browser regression passed 16 of 17 stages. The unit stage failed. The translation check passed after correction. Two operations assertions also failed on clean main. A deployment rehearsal failed for different reasons on the two branches.
- The full browser suite stopped after case 467 of 968. It had recorded failures, including visual differences also seen on main. The isolated run used port 3211 for sign-in, while some existing tests require 3101. The queued complete unit rerun at the final revision did not start.
- D-338 remains open. There is no approved attendance identity matcher or consented, labelled genuine/impostor test set. Photo consent and location tests do not measure false accepts or false rejects. D-693 still requires the designated reviewers.

## Continue from another account

1. Clone the repository and check out `pack/28-workforce-geo-attendance-and-approvals`. Use Node 24, run `npm ci`, copy `.env.example` to a local `.env`, and use disposable local databases.
2. Run `npm run build` and `npm run erp:regression -- --skip-e2e`. Capture the full unit output using `node scripts/test_coverage.mjs` if the regression summary truncates a failure.
3. Run `npx playwright test` with the repository's Chrome configuration and ports 3100 and 3101 available. Avoid running both pack suites against the same database or ports. Compare residual failures against a clean checkout of `9289591e` using the same configuration. Review snapshot differences before approving changes.
4. Obtain the matcher and authorized evaluation pairs from the owner before measuring biometric accuracy. Record the threshold, attempt counts and errors. Merge only after the required checks pass.
