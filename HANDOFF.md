# Prompt 16 · Users, access and administration

**Status on 15 December 2026 UTC** — Implementation and functional verification are complete. Six official visual tests remain red. The stored desktop images show an older shell and there are no matching tablet images. No checked-in screenshots have changed. Prompt 17 is queued and has not started.

## Source and recovery

- Repository [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). The fetched branch `checkpoint/ui-light-16-20261215-1631` matched `2445442003ea907a8b3354368ee9ff3d09b9370a` exactly. A second remote lookup confirmed the same SHA. The checkpoint remains unchanged.
- Work continued on `resume/ui-light-16-verified` in `/workspace/ERP_SAP-CLS-p16`. The comparison base for the complete change is `fc63c5029a9436b4f652ce004605132cfc11aae3` on the original main line. The earlier checkout was left in place. No push or merge was made.
- Use `git status -sb`, `git log -2` and `git merge-base --is-ancestor 2445442003ea907a8b3354368ee9ff3d09b9370a HEAD` before continuing. If the local branch is unavailable, fetch the checkpoint and restore the separate incremental Git bundle supplied with this handoff. A bundle needs the checkpoint commit in the receiving repository. To recover in another clone, run these commands after putting the supplied bundle in the current directory. The existing checkout can keep using the working branch.

```bash
git fetch origin refs/heads/checkpoint/ui-light-16-20261215-1631
test "$(git rev-parse FETCH_HEAD)" = 2445442003ea907a8b3354368ee9ff3d09b9370a || exit 1
git bundle verify ui-light-16.bundle
git fetch ./ui-light-16.bundle refs/heads/resume/ui-light-16-verified
git switch -c recovered/ui-light-16 FETCH_HEAD
```

- The original Prompt 16 attachment and previous ignored evidence were unavailable. Scope was recovered from the checkpoint handoff, route inventory, project documentation and `docs/ui/light-theme-spec.md`. Evidence was recreated. Dependencies, temporary test databases and synthetic accounts were sufficient for all local checks. No production credentials or database were needed.

## Goal and decisions

Prompt 16 of 31 covers nine administration and 21 IAM routes. LoginPage is excluded. Preserve the approved design, role checks, data, API contracts, workflows and validation. No server, schema, migration, seed or dependency changes were made. The verification reruns exceeded the original three-hour estimate.

- Reuse the shared header, overflow actions, KPIs, forms, phone action bars, loading and retry states and tap-to-read text. Keep 44 px touch targets, 16 px phone inputs and the shared 600, 1200 and 1600 px breakpoints. The detailed rules are in `NOTES-ui.md` under Prompt 16.
- Only complete local tables use local ordering. Paged Users, Roles and organisation screens keep server sorting. Bounded reports and histories retain server order. Effective permissions exports the complete filtered set across the 100-row display window. Editable matrices, bulk data and geofence coordinates retain meaningful order.
- The three languages have matching key and placeholder sets. Dynamic actions, history and field labels are localised without translating stored values. First and last tabs remain reachable, delayed list reloads restore rule focus and populated backup timestamps fit. A small shared shell change prevents a translation refresh from overwriting the active page title.
- The initial connector pull time now represents the start of the Indian business day in UTC. It previously fell in the future before 05:30 IST. The sign-in test only extends a verified lock on disposable fixture data. Production lock duration and validation are unchanged.

## Verification and remaining failure

- The final production build, bundle budget (225.6 KB gzip), lint, type check, 56 focused tests, route declarations, E2E isolation and secret scan passed. The full Node run used the input checkpoint in a separate clean checkout. It had 2,362 passes, seven failures, 17 skips and zero cancellations. All seven failures subsequently passed, including the original rollback test on port 3392 after removing its own stale test listener. The full suite was not repeated end to end after the edits. Separate service runs passed 15 PostgreSQL tests and 20 storage and antivirus tests.
- Latest browser results including retries across 47 files are 403 passed, 29 skipped and six failed out of 438. Mobile passed all 138 applicable cases. Both the registry sweep at 360 px and the all-features 755-route crawl passed. The 29-route mobile axe run reported zero violations. The separate seeded checks cover all 180 combinations of language, route and 360 or 820 px width, including onboarding. The ignored coverage report includes all 30 new checks and 164 earlier ones.
- Median ready times under emulated Fast 3G were 3.972 s on Support and 4.455 s on Help. The boot shell appeared around one second. The longest recorded main-thread task was 201 ms. See `NOTES-ui.md` for individual runs and limitations.
- The six failures stop at `/admin/control` in `e2e/a0-visual.spec.js` on desktop and tablet. All nine current captures of that route are pixel-identical to the pre-Prompt 16 build across the three themes and three widths. Of 261 desktop comparisons with checked-in images, all differed. The 261 corresponding tablet references are absent. Fresh desktop and tablet captures agree within the 1% limit. A second read-only run on the final production build passed all 522 candidate comparisons in six theme tests. This measures reproducibility. No candidate constitutes approval.

## Next step

Review the visual package under `docs/erp/E2E_EVIDENCE.md` §3. A second person must review the proposed references in a pull request. The offline list in `visual-review.md` enumerates all 522 candidates. With permission to publish, prepare the baseline proposal for the design and module owners, review each image, record their approval and rerun both official projects with snapshot updates disabled. Do not replace references to silence a failure. Do not merge or change the checkpoint.

Only after Prompt 16 is verified, proceed with `17-company-set-up-messages-and-policies.md`. The attachment is outside Git. Start by reading carry-over notes and the 44 core, msg and pol rows and by capturing the 17-before images. No Prompt 17 implementation has begun.

## Evidence and jobs

- No Prompt 16 verification jobs remain active at handoff. The test databases and worktrees are disposable. A reset requires fresh processes. The thread goal requests continuation when supported. External review and any missing attachment still require input.
- The local archive `/workspace/ui-light-16.zip` contains the review viewer, 90 standard pairs, 39 additional enabled or signed-in pairs, phone language captures, proposed visual references, pixel results, measurements, browser case histories, summary and coverage. Extract it and open `index.html`. Reports, screenshots, browser profiles, local configuration, databases and credentials are excluded from Git. The code bundle is `/workspace/ui-light-16.bundle`.

## Setup and run

Use Node 24 and npm 11 (tested on 24.22.3 and 11.19.1). From the working branch run `npm ci`. Run `npm run dev` for the API on 3000 and Vite on 5173, or `npm run build` then `npm start`. Local SQLite databases are initialised on start. Use disposable databases for tests. Playwright's test servers replace their own fixture databases. Run each browser project separately with ports 3100 and 3101 free. Keep deployment tests separate from a populated dist directory and avoid competing CPU-heavy checks. The cloud worker used 180 s start and general test timeouts, 40 s actions and 45 s expectations. Test-specific timeouts remained in force.

Preserve the marked `reports/ui-coverage.md` before regenerating the inventory. The evidence archive also supplies `routes.txt` and `specs.txt`. The main commands are below.

```bash
npm run lint
npm run typecheck
node --test --test-reporter=spec tests/bi-control-tower.test.js
ERP_TEST_TIME_FACTOR=3 npm test
NODE_ENV=production npm run build
npm run erp:bundle-budget
npm run erp:route-check
npm run erp:secret-scan
node scripts/e2e_isolation_audit.mjs
npm run ui:coverage
export PW_EXE=/usr/bin/chromium
awk -F' *[|] *' '$4=="16" {print $3}' reports/ui-coverage.md > /tmp/ui16.routes
awk -F' *[|] *' '$4=="16" {print $5}' reports/ui-coverage.md | tr ',' '\n' | sed 's/^ *//;s/ *$//' | sort -u > /tmp/ui16.specs
wc -l /tmp/ui16.routes /tmp/ui16.specs
export PAGES_ROUTES_FILE=/tmp/ui16.routes VISUAL_ROUTES_FILE=/tmp/ui16.routes
export A11Y_ROUTES=/tmp/ui16.routes MAN_ROUTES=/tmp/ui16.routes UI_SHOTS_ROUTES=/tmp/ui16.routes
for project in desktop tablet mobile; do
  npm run test:e2e -- --config=playwright.local.config.js --project="$project" --update-snapshots=none $(cat /tmp/ui16.specs) e2e/p046-org-chart.spec.js
done
UI_SHOTS_TAG=16-after npm run ui:shots -- --config=playwright.local.config.js
```


Separate checks with disposable PostgreSQL 17, MinIO and ClamAV 1.4 used the configured service test environments and the following suites.

```bash
node --test tests/db-async-*.test.js tests/pg-schema.test.js
node --test tests/storage-contract.test.js tests/files-object-storage.test.js
```

## Prompt 16 routes

```text
/admin/control
/admin/connectors
/admin/api
/admin/bulk
/admin/data-migration
/admin/backups
/admin/archive
/help
/admin/support
/welcome
/account/profile
/account/security
/account/sessions
/admin/users
/admin/roles
/admin/assignments
/admin/effective-access
/admin/legacy-access
/admin/sod/rules
/admin/sod/violations
/account/elevation
/admin/elevation-approvals
/admin/access-reviews
/account/access-review
/admin/security/policy
/admin/organisation
/admin/projects
/admin/org-chart
/admin/cost-centres
/admin/security/login-history
```
