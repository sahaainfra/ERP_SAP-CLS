# Prompt 15 checkpoint

Development paused at the user's request on 2026-12-15 around 14:04 UTC. This checkpoint is on `checkpoint/ui-light-15-20261215-1404` in [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). Keep it separate from main until the user requests otherwise.

## Goal and scope

Complete the light UI redesign for all 53 `eng` routes covering approvals, workflow, tasks, notifications, alerts, controls, documents and imports. Follow `docs/ui/light-theme-spec.md` and the Prompt 15 entry of `NOTES-ui.md`. Retain routes, test IDs, accessible labels and behavior. The scope is UI only. Keep server code, database, APIs, validation, permissions and workflow steps unchanged. Use the shared design system, tokens and English, Hindi and Telugu translations. The original target was about three hours including checks, three-width before and after captures, and Fast 3G measurements.

## What is saved

- Main already contains Prompt 15 in commit `ab2c72bb6643426f475f7fbc6631b4c38014ac0f`. That push was verified before the pause request. The implementation, locale files, initial UI test updates and notes are part of this branch's history. Prompt 14 ended at `0a4c14632`.
- The only unfinished tracked changes at pause were in `e2e/notifications.spec.js` and `e2e/pages.spec.js`. They are included with this handoff. The notification test now selects a combobox across search regions and reads the first shared KPI value. The page checklist keeps title, count and search checks for all tables, and requires an export menu only for List Reports. Plain tables share the toolbar class. Both files passed targeted ESLint. Browser verification of these edits is incomplete.
- The 53 route rows are checked in the local, Git-ignored `reports/ui-coverage.md`. Each route was opened. No route was checked only in code. The checked paths are recorded at the end of this file for a fresh checkout.
- Temporary scripts, local databases, generated builds, browser traces, test images, logs, credentials and environment files are excluded from the commit. Local evidence remains in this workspace while it exists. No approved snapshot was overwritten.

## Implementation decisions

- Shared headers, KPIs, action bars, badges, phone cards, loading and empty states, error recovery and tap-to-read labels replace repeated markup. Six small stylesheets were consolidated. The workflow canvas and authority grid scroll independently. Configured authority columns are shown initially, with search and a control to reveal empty columns.
- Both inboxes emphasize amount and requester. Approve is primary and Reject uses soft danger styling. Today highlights and counts due items on the current page in India time because there is no server filter. Overdue uses the existing SLA query, including escalations. By me opens submissions. Inbox search waits 300 ms or runs on Enter.
- Complete collections use the shared plain-table controls. Server-paged or capped collections retain supported server ordering and filters. Editable grids retain their workflow order. See the table inventory in `NOTES-ui.md`.

## Results at pause

- Full lint, typecheck, production build and bundle budget passed. The last build measured 225.3 KB gzip on first download. Each language has 3,180 keys with matching placeholders. The 360 px accessibility sweep, device matrix and sign-in journeys passed.
- After retries the seeded checks covered all 53 pages in each language at 360 and 820 px. No page overflow, undersized targets or page errors were recorded. At 820 px the import template designer's justification help value scrolls inside its editable input in each language. Check that case manually. Approval chips, local table controls and authority-grid expansion passed at 360, 820 and 1280 px.
- Before captures are complete, 159 images. Two Authority Limits captures needed a Chromium fallback. All 53 desktop and 53 tablet after captures were reviewed. The mobile set was still running, with a timeout on `/approvals/task`. Finish the visual comparison, including the additional populated examples. The separate visual regression suite found old desktop references with a different header and role, and missing tablet references. Follow `docs/erp/E2E_EVIDENCE.md` for review.
- All 32 relevant Playwright specs were launched for desktop, tablet and mobile. The provisional retry-aware count at 14:04 UTC was 271 passed, 86 skipped and 24 failed across 381 cases. This includes earlier failures awaiting reruns. Capture final counts from the logs before interpreting them. The full 755-route crawl reached 100% coverage and flagged a blank `/bill/client-bill-new`, outside eng.
- Known open checks include the notification totals selector, the plain-table export assumption, intermittent missing headings or requests still pending during page sweeps, visual baselines, and tablet functional retries. The desktop offline conflict scenario passed after replacing an expired test timestamp with a fresh capture time. The seven-day server rule was preserved.
- The full Node test suite was running. Three failures had appeared in `tests/deploy.test.js` involving the rollback rehearsal, restore fallback and artifact rejection. Retry in a clean checkout under lighter load and inspect the final output for other failures. The earlier Prompt 14 static-audit issues are documented in `NOTES-ui.md`.
- Preliminary cold Fast 3G measurements on a busy runner used 360 px, 150 ms latency, 1.6 Mbps down and 750 Kbps up. For `/notifications/preferences` the boot shell appeared at 1.20 s and skeleton at 2.64 s. For `/admin/templates` they appeared at 1.71 s and 4.33 s. Longest main-thread tasks reached 425 and 1,097 ms respectively. Repeat under lighter load before concluding that startup is responsive. These are provisional results.

## Running jobs and resumption

At pause, previously started local verification jobs were still active. They may finish independently. No development server or test process needs to be restarted just to inspect the checkpoint.

- The full `npm test` job writes to `/tmp/e15-node.log`. Playwright retries for tablet, the page checklist and mobile UI sweep, plus after screenshots, were running. Previously queued scripts cover missing screenshots and further notification and desktop checklist retries.
- In the original workspace, inspect `/tmp/e15-*.status` and matching logs, run `/tmp/e15-newstatus` and `python /tmp/e15-e2e.py` if still present. The latter aggregates tests across attempts. Check timestamps and which version each worker loaded. A missing status file is inconclusive without checking the process. The local QA servers used ports 3503 and 3504. Test runs used isolated ports and databases.
- Generated evidence lives in `reports/ui-shots/15-before`, `reports/ui-shots/15-after`, `reports/ui15`, `/tmp/e15-combined.jsonl` and `/tmp/e15-perf-loaded.jsonl`. The temporary paths and running processes do not transfer to a fresh checkout. Jobs cannot resume mid-test after termination. Keep completed captures, rerun missing routes or individual specs, and restart the full Node suite if interrupted.

## Setup and run

Use Node 24 or later and npm. This workspace used Node 24.22.3 and npm 11.19.1. From the repository root on the checkpoint branch, install dependencies with `npm ci` on a fresh checkout. Run `npm run dev` for the API on port 3000 and Vite on 5173. Alternatively run `npm run build` and `npm start`. The local database is created and migrated on startup. Use disposable test databases for browser tests.

After the user resumes development, first collect existing job results. Then recheck the two pending test edits with a freshly launched worker. The following commands assume system Chromium and the repository's local Playwright config. With a different installation, set PW_EXE to the installed Chromium executable. Run browser jobs sequentially when sharing the default ports.

```bash
export PW_EXE=/usr/bin/chromium
awk '/^### Checked paths/{p=1;next} p && /^\//{print}' HANDOFF.md > /tmp/eng15.routes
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
