# Prompt 15 — development checkpoint and handoff

**Paused:** 15 December 2026, approximately 21:26 IST.
**Repository:** https://github.com/sahaainfra/ERP_SAP-CLS
**Checkpoint branch:** `checkpoint/ui-light-15-20261215-2126-ist`
**Base:** GitHub `main` at `fc63c5029a9436b4f652ce004605132cfc11aae3`.
**Scope of this checkpoint:** all code already in the verified remote base and this updated handoff. The current session has no ERP checkout, index, or working tree; no new uncommitted project files can be reviewed, recovered, or claimed saved. This is a remote-state checkpoint, not a verified snapshot of another session's local worktree. Development is paused; do not merge or resume without instruction.

## Original goal

Complete the UI-only light-theme redesign for all 53 eng routes covering approvals, workflow, tasks, notifications, alerts, controls, documents and imports. Follow `docs/ui/light-theme-spec.md` and Prompt 15 of `NOTES-ui.md`. Preserve routes, test IDs, accessible labels, business logic, server code, database, APIs, validation, permissions and workflow behavior. Use the shared design system and English, Hindi and Telugu translations. Verify desktop (1280 px), tablet (820 px), mobile (360 px), before/after evidence and cold Fast 3G performance.

## Completed and preserved

The previous checkpoint, `checkpoint/ui-light-15-20261215-1404` at `bb076e90de0b0ef23b07f9718bd38717054799b7`, is an ancestor of the verified base. GitHub compare confirms main is three commits ahead and zero behind that checkpoint:

- `a8bd15f790b48a8e032b7af969af24af16461093` — isolate UI sweep companies and verify notification language after retry.
- `45dc3995afe4b7c249ee0633ee990f75ed887932` — separate Style Guide sample data from the audited UI page.
- `fc63c5029a9436b4f652ce004605132cfc11aae3` — record Prompt 15 verification, outstanding visual reviews and cold Fast 3G measurements.

The seven paths changed since the previous checkpoint are `NOTES-ui.md`, `e2e/fixtures.js`, `e2e/notifications.spec.js`, `e2e/pages.spec.js`, `e2e/ui-v3.spec.js`, `src/client/modules/ui/StyleGuidePage.jsx`, and `src/client/modules/ui/styleGuideSamples.js`. All are already committed in the base. This checkpoint changes only HANDOFF.md. No production development changes, tests, builds, dependency installs, merges, force-pushes, or environment changes were performed in the pause session.

## Key decisions

- Use shared headers, KPIs, action bars, status badges, phone cards, loading/empty/error states, and tap-to-read labels. Workflow canvas and authority grid scroll independently; the authority grid reveals unconfigured columns on demand.
- Approval inboxes emphasize amount and requester. Approve is primary; Reject uses soft danger styling. Today is a current-page highlight/count in India time (no server filter), Overdue uses the existing SLA query including escalations, and By me opens submissions. Search waits 300 ms or runs on Enter.
- Retain supported server sort/filter on paged or bounded data. Complete collections use shared table controls; editor grids retain workflow order. See the Prompt 15 table inventory in NOTES-ui.md.
- Use separate seeded companies for parallel/shared-database UI checks and wait for route headings. Keep Style Guide sample data separate from real business figures without weakening the audit. No server, schema, authorization, workflow or audit-rule changes.
- Preserve existing approved visual references until a named design review under `docs/erp/E2E_EVIDENCE.md`.

## Latest recorded verification (from NOTES-ui.md at the base)

These are prior recorded results, not tests newly run by this pause session.

| Check | Recorded result |
| --- | --- |
| Lint, typecheck, E2E isolation audit, production build, bundle budget | Passed; first download 225.3 KB gzip |
| 32 Playwright specs, three projects | 289 passed, 86 conditional/built-in skips, 6 visual failures; total 381 |
| Phone route crawl | 755 routes, 100% coverage, no findings, including the formerly blank client bill route |
| Accessibility | 53 routes at 360 px; no axe violations, page overflow or undersized measured targets; inputs below 16 px reported on 36 routes |
| Seeded English/Hindi/Telugu checks | 318 combinations at 360 and 820 px; no page errors, denied routes, overflow or small measured targets |
| Visual captures | 159 before/after pairs compared; all 159 after captures passed the standard capture command; 59 additional manual screens without errors |
| Full Node suite (before final Style Guide fix) | 2,366 passed, 17 skipped, 3 failed out of 2,386 |
| Focused follow-up | All 5 document intelligence tests and all 4 page audit tests passed; 9 Style Guide browser checks passed |
| Service checks | PostgreSQL 17: 15 passed. MinIO/ClamAV: 20 passed; separate runs covered all 17 skipped cases; disposable containers stopped |

Cold Fast 3G measurements (three fresh Chromium contexts at 360 x 740; cache disabled, service workers blocked, 150 ms latency, 1.6 Mbps downstream, 750 Kbps upstream; times from navigation):

| Route | Median first contentful paint | Median first skeleton | Median heading | Longest task |
| --- | --- | --- | --- | --- |
| /notifications/preferences | 0.960 s | 2.023 s | 3.118 s | 53 ms |
| /admin/templates | 0.960 s | 2.148 s | 3.054 s | 83 ms |

Prior busy-runner pauses did not recur under lighter load. These are emulated results, not a physical-device test. A heading is not proof all requests completed.

## Unfinished work and known errors

1. Six visual cases stop at Workflow Definitions at 360 px (light, dark, high contrast): desktop references use the old shell/SYSADM while the test identity is SUPADM; tablet references are missing. Later comparisons were not exercised by those failed tests. Review evidence before accepting new references.
2. The full Node suite has not been rerun after the Style Guide fixture refactor. The full-run document query exceeded the 500 ms threshold (1,345 ms under load) but all document intelligence cases passed in isolation; two page-audit failures passed after the fixture separation. Rerun the full suite in an isolated, lightly loaded environment and record results.
3. Review the compact inputs reported on 36 mobile routes, including real touch/device behavior. The 820 px import designer justification help scrolls within its editable input in each language; Home/End worked without changing its content. Physical-device startup/interaction remains unverified.
4. Local evidence archive `reports/ui-shots/15-review.zip`, coverage report, earlier screenshots, logs, traces, temporary scripts, local/test databases, and any work from another session were not available in the pause workspace. They are not included or claimed saved. Recover the original workspace/evidence if available, or regenerate selectively. Existing Git history is retained.
5. This session has no local Git repository. The original working tree and staging area, its untracked files, and any additional local commits cannot be inspected for relevance or secrets; no such files are included. Do not discard a previous checkout until its work is reconciled. No credentials, environment files, or unrelated scratch artifacts are added in this checkpoint.
6. GitHub branch and commit verification is possible via the authenticated repository connector. Local HEAD-to-remote comparison is not possible without the original checkout.

## Jobs and resumption

- No ERP development, build, or test processes were found in the current pause environment. The previous checkpoint's original local worker processes cannot be observed or stopped here. They cannot resume mid-test if their host was terminated; rerun only missing or failed checks after recovering completed logs.
- The GitHub Actions API listed CI run 49576209144 on main at the base as queued at the pause check: https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49576209144 . The in-progress listing returned an inconsistent total without run details, so other jobs could not be confirmed. No CI jobs were cancelled, triggered manually, or restarted. Check actual statuses in GitHub Actions when resuming.
- The historical original checkpoint listed `/tmp/e15-*.status` and `/tmp/e15-node.log`, `/tmp/e15-combined.jsonl`, `/tmp/e15-perf-loaded.jsonl` and QA servers on ports 3503/3504. Those paths were not present as verified ERP evidence in this session; the later NOTES-ui.md records the rerun results.

## Setup and run (only when the user resumes)

Open the original worktree FIRST if it exists; review its status/diffs and preserve uncommitted changes separately before switching branches. For a fresh clone:

```bash
git clone https://github.com/sahaainfra/ERP_SAP-CLS.git
cd ERP_SAP-CLS
git switch checkpoint/ui-light-15-20261215-2126-ist
nvm use                 # Node 24 required
npm ci
cp .env.example .env    # on Windows use copy; set secrets locally, never commit
npm run dev             # API :3000, Vite :5173
# or npm run build && npm start
```

Use disposable test databases and isolated browser workers. For verification after resumption use `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run erp:bundle-budget`, and `npm run erp:regression` as appropriate. The README and `docs/erp/ARCHITECTURE.md` describe setup; the regression report is `reports/regression/report.html`. Configure locally installed Chromium (e.g. `PW_EXE=/usr/bin/chromium` where applicable); use `playwright.local.config.js` and the three projects for the exact 53-route tests. Follow `docs/erp/E2E_EVIDENCE.md` for visual review. Do not commit local .env, traces, DBs, logs, credentials, or generated builds.

## Next step

Stop development now. On explicit resumption, first locate the original checkout and reconcile any uncommitted work with this remote-only checkpoint. Confirm the saved commit and review the old visual references. Collect CI results, rerun the full Node suite after the latest fix, complete the six visual comparisons and physical mobile checks. Record evidence in NOTES-ui.md. Keep this checkpoint separate until the user explicitly authorizes a merge.

## Verified route inventory

These paths are carried forward from the original checkpoint and previous verification reports.

### Checked paths/{p=1;next} p && /^\//{print}' HANDOFF.md > /tmp/eng15.routes
export PAGES_ROUTES_FILE=/tmp/eng15.routes
export VISUAL_ROUTES_FILE=/tmp/eng15.routes
npm run test:e2e -- --config=playwright.local.config.js --project=desktop e2e/notifications.spec.js:339 e2e/pages.spec.js:37
npm run test:e2e -- --config=playwright.local.config.js --project=tablet e2e/pages.spec.js:37
npm run lint
npm run typecheck
npm test
npm run build
npm run erp:bundle-budget
UI_SHOTS_ROUTES=/tmp/eng15.routes UI_SHOTS_TAG=15-after-review npm run ui:shots -- --config=playwright.local.config.js
```

On a fresh checkout, `npm run ui:coverage` regenerates the route to spec mapping. Preserve any local ticks first. Run the union of the eng specs on the three projects with the repository's Playwright config. Use the previous commit `0a4c14632` in a separate checkout if the before captures must be regenerated.

## Next step

Reconcile the outstanding results, especially the two edited specs. Diagnose remaining failures, finish missing captures and compare them, rerun Fast 3G and document final measurements and unresolved work in `NOTES-ui.md`. The evidence archive was not finalized. Do not promote the checkpoint or visual references as part of this pause.

### Checked paths

All 53 paths below were opened and checked in English, Hindi and Telugu.

```text
/admin/workflows
/admin/workflows/editor
/admin/workflows/monitor
/workflow/instance
/admin/approval-matrix
/admin/approval-matrix/editor
/admin/authority-limits
/admin/approval-simulator
/workflow/delegations
/admin/escalation
/approvals
/approvals/task
/approvals/submissions
/field/approvals
/admin/controls
/admin/reason-codes
/controls/exceptions
/controls/dashboard
/admin/raci
/accountability
/reports/accountability
/notifications
/notifications/preferences
/admin/notification-templates
/admin/notification-deliveries
/admin/communication-log
/admin/communication-channels
/admin/communication-consents
/tasks
/tasks/task
/tasks/new
/tasks/team
/admin/task-routing
/alerts
/admin/alert-rules
/admin/alert-rules/editor
/documents
/documents/document
/documents/new
/admin/document-types
/admin/templates
/admin/templates/editor
/documents/generated
/admin/signatures
/import
/import/job
/admin/import-templates
/field/forms
/field/sync
/field/sync/conflicts
/admin/devices
/projects/activity
/engine/sample-docs
```


