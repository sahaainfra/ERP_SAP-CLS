# E2E evidence and visual baselines (PACK-48, AUD-DEF-017)

The E2E run proves behaviour; the screenshots and JSON it writes are **evidence** that a person looks at. Evidence is never written into
tracked files by an ordinary run, and a visual baseline never changes without a named reviewer.

## 1. Where the run writes

| What | Spec writes to (by default) | Belongs in (after review) |
|---|---|---|
| Screenshots of a part | `reports/e2e-evidence/screenshots/<part>/` | `docs/erp/screenshots/<part>/` |
| Accessibility sweep, device matrix | `reports/e2e-evidence/a11y/` | `docs/erp/a11y/` |
| Manual capture summary | `reports/e2e-evidence/manuals/` | `docs/erp/manuals/` |
| Failure traces and screenshots | `test-results/`, `playwright-report/` | not kept |

Playwright empties `test-results/` at the start of every run, so the evidence is kept in `reports/e2e-evidence/` instead (D-914 follow-up, 2026-12-01).

Each spec names the tracked place its evidence belongs to through `evidence('docs/erp/…')` (`e2e/output.js`); the helper puts it under
`reports/e2e-evidence/` (ignored by git). `ERP_E2E_WRITE_DOCS=1` writes straight to `docs/erp/` for a one-off run of one spec.
`ERP_E2E_OUT` moves the evidence folder.

CI checks it: after each E2E shard, `node scripts/git_clean_check.mjs` fails the job if any tracked file changed or an untracked file
appeared outside the ignored folders.

## 2. Promoting the evidence of a completed part

1. Run the part's specs (desktop and mobile): `npx playwright test e2e/<spec> --project=desktop --project=mobile`.
2. `node scripts/promote_evidence.mjs screenshots/<part> --dry-run` lists every file that is **added** or **CHANGED**; then run it without
   `--dry-run` to copy them into `docs/erp/`. Byte-identical files are not touched; nothing is deleted.
3. Commit the images with the part's completion report, in their own commit (`docs(<part>): evidence`), and list each changed image in the
   pull request description.

## 3. Visual baselines (`toHaveScreenshot`)

The baselines live next to their spec (`e2e/a0-visual.spec.js-snapshots/`, `e2e/portal-p2501.spec.js-snapshots/`). A run compares and
never rewrites them; a missing baseline is written by Playwright as a new untracked file, which the CI clean check then refuses, so a
baseline cannot appear unreviewed.

| Step | Who | How |
|---|---|---|
| Propose | the developer whose change moves pixels | `npm run test:visual:update` on the reference machine (Linux, Chrome, the fonts of `src/client/fonts`), commit the changed PNGs alone with the code change, and list every image in the pull request with one line on why it changed |
| Review | a second person: the design owner of 03.01 for the shell and tokens, the module owner for a module page | open each image in the pull request's file view (GitHub shows old and new side by side), compare at 100 %; any change not explained by the description is a refusal |
| Approve | the reviewer | an approving review on the pull request that names the images ("baselines reviewed: a0-visual light/dark/hc"); the change merges only with it |
| Record | the developer | a line in the part's `docs/erp/COMPLETION/<part>.md` with the commit and the reviewer |

A baseline is never updated to make a failing run pass without that review; a flaky comparison is fixed by masking the changing region
(`mask:` in the spec) or by fixing the page, and the mask is reviewed like a baseline.

## 4. Data of a spec

The run uses one throw-away database per run (per CI shard). A spec that owns its data makes its own company
(`isolatedCompany()` in `e2e/fixtures.js`, or `/api/v1/iam/org/companies` inline as 204 specs do), so it neither sees nor changes another
spec's records. `node scripts/e2e_isolation_audit.mjs` lists the specs that still use the shared company 1; the regression stage
`e2e-isolation` fails when that list grows (D-908 tracks the 54 of 2026-12-01).
