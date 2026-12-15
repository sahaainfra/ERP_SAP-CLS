# Prompt 16 checkpoint · Users, access and administration

Development paused by request on 15 December 2026 at 16:31 UTC. Resume from branch `checkpoint/ui-light-16-20261215-1631` in [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). The base is `fc63c5029a9436b4f652ce004605132cfc11aae3` on main. This saves the uncommitted work from `ui-light-16`. The earlier Prompt 15 handoff is available with `git show fc63c5029:HANDOFF.md`, and its verification results are in `NOTES-ui.md`.

## Goal and constraints

Complete Prompt 16 of 31 from `16-users-access-and-admin.md`. Apply `docs/ui/light-theme-spec.md` across 30 IAM and admin routes, excluding LoginPage. Use the shared components from Prompts 07–12, existing tokens and only 600, 1200 and 1600 px breakpoints. Keep English, Hindi and Telugu labels readable at 360 and 820 px, 44 px touch targets, phone card layouts and tap-to-read truncation. Keep the approved UI, routes, test IDs, accessible names, field names, data and behavior. Preserve permissions, APIs, workflows, validation, server, database, seeds and migrations. No new dependencies, flags, navigation entries or additional exposure of sensitive values.

The original three-hour time box began around 15:29 UTC. About one hour of work was done before the pause. The requested eventual completion commit is `ui-light 16: iam and admin pages`. This is an unfinished checkpoint. Do not merge or resume development until requested.

## Work saved

- Updated all 30 route surfaces and their related forms, dialogs, detail views and tables. Added scoped IAM and admin CSS, shared headers and overflow actions, KPI tiles, feedback, field and phone action layouts, text truncation and links back to Settings on security screens.
- Added IAM QueryState using the shared Skeleton and QueryError, SettingsLink, static label translation support, and admin ReportTable. Report tables mount on first open so closed disclosures do not contain an extra Sort summary.
- Complete local tables use the shared controls. Effective permissions retains URL search, record and result scope, and exports the full filtered set across the 100-row display window. Server-paged Users, Roles and organisation lists keep the existing server sort. Keep bounded history, assignments, approvals, review queues, login activity and similar subsets in server order. Keep editable matrices, ordered geofence coordinates, bulk entry and limited previews in their original order.
- Added Telugu IAM and registered it, expanded English and Hindi IAM, and filled Telugu admin locale gaps. Checked 1,562 IAM keys and placeholder parity. The new files and six changed E2E specs are included. The tests now reuse the generated account password, close the phone drawer, open the site action menu, and find users or permissions beyond the first page before asserting state.
- Changes are confined to the two client modules, locale resources, tests and this handoff. No production credentials, local environment, SQLite files, dependencies, compiled output or browser data are included.

## Verification at pause

Runs overlapped several UI builds. Repeat on the saved revision before sign-off.

- Captured and inspected 90 `16-before` screenshots. A separate seeded review opened all 30 pages in English, Hindi and Telugu at 360 and 820 px. All 180 combinations passed after fixes to the organisation chart and tablet sort labels. The last translation and loading-state changes still need a fresh pass. The 360 px axe sweep covered 29 routes with no violations, page overflow or undersized measured targets. Onboarding was verified separately.
- Full lint and type checking passed. The last role spec edit passed focused ESLint. Production builds passed. An earlier bundle check passed at 225.5 KB gzip for the first download. Repeat the stock build and budget after the last CSS change.
- The 755-route mobile crawl reached 100% coverage with zero findings. The scoped page, layout, accessibility and manual-screen sweeps passed where applicable. Playwright covered the 46 mapped specs plus `p046-org-chart.spec.js`. After retries desktop had 134 passes, 9 skips and 3 visual failures. Tablet had 131 passes, 12 skips and 3 visual failures.
- Mobile functional testing stopped during `responsive.spec.js` at case 113 of 137. The first 112 had 104 passes, one skip and seven failures. All seven passed in fresh runs. The separate mobile roles and sign-in retries also passed. Rerun the full mobile group or at least responsive, roles, shell, signin, sod and users. The original interrupted group used an older copy of several tests.
- Six `a0-visual.spec.js` cases stop at `/admin/control` at 360 px in light, dark and high contrast. Desktop references show the earlier shell with the same permission gate. Tablet reference images are missing. The mobile project skips this spec because it sets its own widths. No baselines were changed. Follow the named review process in `docs/erp/E2E_EVIDENCE.md`. Remaining screens in that spec were not compared.
- Full `npm test` used a disposable checkout without dist and an earlier copy of the client. On interruption its summary showed 1,243 passed, 2 failed, 8 skipped and 198 cancelled. This is a partial run. The volume case in `tests/bi-control-tower.test.js` failed under concurrent load and needs an isolated retry. The design-literals check flagged the two min-width media queries. They now use the same 600 px range syntax as the project. All 29 targeted design, i18n, table control, link and shell checks passed after that fix. The PostgreSQL, MinIO and ClamAV integration reruns are pending.

## Jobs and local evidence

The full Node job and mobile Playwright group were stopped on request. The waiting follow-up script for the final layout review and service tests was stopped before it launched them. No verification job is scheduled to resume. Restart from a fresh worker and test database. Partial logs are useful for diagnosis only. In the original workspace, ignored `reports/ui16/` contains logs, QA utilities, route and spec lists, localized examples, layout data and comparison inputs. `reports/ui-shots/16-before/` contains the before set. Temporary copies under `/tmp/erp16-*` and generated reports are machine-local. They do not travel with Git. Do not commit test databases, test identities, traces or local environment files.

## Setup and run

Use Node 24 (tested with 24.22.3) and npm (11.19.1 here). Fetch the checkpoint, compare its full SHA with the verified ID reported to the user and create a new working branch from that exact SHA. Read this handoff, `NOTES-ui.md` and the design spec before editing. Run `npm ci` on a fresh checkout. Use `npm run dev` for the API on 3000 and Vite on 5173, or `npm run build` followed by `npm start`. Local databases are created and migrated on startup. Use only disposable databases for verification. Check for missing required configuration before proceeding.

Run from the repository root. Use the local Playwright configuration with system Chromium if available. Preserve any existing coverage ticks before regenerating the ignored report.

```bash
npm run lint
npm run typecheck
node --test --test-reporter=spec tests/bi-control-tower.test.js
npm test
NODE_ENV=production npm run build
npm run erp:bundle-budget
npm run ui:coverage
export PW_EXE=/usr/bin/chromium
awk -F' *[|] *' '$4=="16" {print $3}' reports/ui-coverage.md > /tmp/ui16.routes
awk -F' *[|] *' '$4=="16" {print $5}' reports/ui-coverage.md | tr ',' '\n' | sed 's/^ *//;s/ *$//' | sort -u > /tmp/ui16.specs
wc -l /tmp/ui16.routes /tmp/ui16.specs
export PAGES_ROUTES_FILE=/tmp/ui16.routes VISUAL_ROUTES_FILE=/tmp/ui16.routes
export A11Y_ROUTES=/tmp/ui16.routes MAN_ROUTES=/tmp/ui16.routes UI_SHOTS_ROUTES=/tmp/ui16.routes
npm run test:e2e -- --config=playwright.local.config.js --project=mobile e2e/{responsive,roles,shell,signin,sod,users}.spec.js
for project in desktop tablet mobile; do
  npm run test:e2e -- --config=playwright.local.config.js --project="$project" --update-snapshots=none $(cat /tmp/ui16.specs) e2e/p046-org-chart.spec.js
done
UI_SHOTS_TAG=16-after npm run ui:shots -- --config=playwright.local.config.js
```

## Next step and carry over

1. On resumption, verify the branch and inspect any remaining logs. Start with the interrupted mobile group and isolated volume test. Rerun full Node before generating dist because deployment tests expect a clean tree. Use separate fresh test servers per browser project. Recheck the six unresolved visual cases with their reviewer.
2. Review remaining dynamic notices, status fragments, table labels and permission text for English fallbacks and truncation, especially on populated records. Repeat all 180 combinations with appropriate identities including an onboarding account. Confirm the phone action bar clears the bottom navigation. Check untouched API values and identifiers.
3. Capture all 90 after images. Compare with the before set. If the local evidence is gone, regenerate `16-before` separately from the base SHA. Default development headers can show permission gates, so also inspect seeded, signed-in screens.
4. Reconfirm the two heaviest mobile pages by transferred JS, CSS and API bytes. The preliminary leaders were `/admin/projects` and `/admin/security/policy`. Measure three cold runs each at 360 × 740 using Fast 3G, 150 ms latency, 1.6 Mbps down and 750 kbps up. Record first paint, skeleton, ready heading and longest task. No final timings exist yet.
5. Tick only verified rows in `reports/ui-coverage.md`. Add Prompt 16 results, timings, tables needing server sort and unresolved items under Carry over in `NOTES-ui.md`. These completion steps have not been performed.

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
