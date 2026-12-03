# W12–W14 integration handover

**Merge status** — Hold for visual review, W11 acceptance and owner UAT. The candidate is local. GitHub returned HTTP 401 to the authenticated API client and the branch push requested credentials.

The tested code is `c96d06d3039104669f74f358131f008647990961` on `review/w13-w14-integration`. Main was `3fedd682519295dba302fdb41a595996ec6955a8` and already included W12. W11 was still a draft at `896576558320145ef3a1ca0e699ae36ad183e4bc`. Merge commit `66e23d3c` brings both histories together for verification. The scoped W13 diff is `git diff 66e23d3c..c96d06d3`. The wave attachments referenced four unavailable documents. The substitute execution scope came from the audit catalogue, repository CI, checked-in fixtures and prior wave handovers. [W11 PR](https://github.com/sahaainfra/ERP_SAP-CLS/pull/47) · [W12 handover](../w12/README.md) · [Fixture revisions](fixtures.txt)

## W12 collaboration

The desktop and 360-pixel touch tests exercised supplier invitation and activation, documents, revocation, receipts, retention, attachments and offline reconnect. The secure conversation tests covered a second device, key changes and encrypted file delivery. The four opt-in messaging screenshot cases skipped by the default run passed when explicitly enabled. The supplier portal also passed again on each device. [Main browser run](main-browser.txt) · [Candidate screenshot run](collaboration-browser.txt) · [Desktop receipts](screens/01-conversation-receipts-pins.png) · [Phone secure thread](screens/05-secure-conversation-mobile.png) · [Portal accounts](screens/mobile-portal-users.png)

## W13 BI, AI and operations

| Baseline assertion | Fixed control |
| --- | --- |
| The employee catalogue request correctly returned 403. The navigation API nevertheless returned Governed Reports in the employee's menu. The existing client test supplied an empty menu and missed the server-generated entry. | The same synthetic employee receives a permission-denied navigation entry. The quantity surveyor, quality engineer and certification manager retain catalogue and menu access. The client, server menu and governed API policy now share the source and certification permission lists. |

Feature-flag and company-specific navigation checks still apply. The API continues to enforce record scope. The integrated browser tested the PM's certified builder, saved report and schedule, with certification by PCMGR and CFO, at both viewports. [Before](navigation-before.txt) · [After](integration-tests.txt) · [Desktop governed report](screens/desktop-governed-reports.png) · [Phone governed report](screens/mobile-governed-reports.png)

The existing morning-report test reconciles procurement free stock after reservations and inspection, director receivables and adjusted payables, and 52 critical assigned tasks including 51 overdue. It checks a second recipient, the 20-row display limit and snapshot reproducibility. The W11 fixture verifies the approved subcontractor bill's AP reference. The role-dashboard and control-tower suites exercise certified metrics and source visibility. The AI fixtures cover opt-in, prompt redaction, audit records and grounded answers. [Integration tests](integration-tests.txt) · [Finance and release controls](release-controls.txt) · [Director report](screens/desktop-morning-report.png) · [AI policy](screens/ai-policy-m.png)

## W14 release decision

| Check | Observed outcome |
| --- | --- |
| Main baseline | 165 API, unit and integration tests passed. 48 browser cases passed on desktop and phone. Four screenshot-only cases were run separately. 23 of 24 static gates passed on the first pass. The secret scanner's Git subprocess encountered a sandbox error. See the direct rerun. |
| Combined W11–W13 candidate | 85 API and integration tests, 28 finance and release-control tests, eight desktop/phone workflow cases and six portal/messaging screenshot cases passed. The nine selected static and build gates passed. The dependency audit reported zero vulnerabilities. |
| Accessibility | Five routes at 360, 768, 1280 and 1920 pixels. All 20 observations completed with zero reported axe violations and zero horizontal overflow. The key-page accessibility suite also passed on main. |
| Backup and release | On main the synthetic 100,000-document backup restored 349,779 rows with matching checksums. On the integrated candidate all eight staging rehearsal steps passed, including preservation of writes across rollback and automatic recovery from failed migration and smoke checks. Rollback took 8.4 seconds against a 60-second target. The first candidate rehearsal lacked dependencies in the temporary staging directory. The rerun used the locked dependencies. |
| Visual comparison | The standard scoped comparison stopped on Backup & DR at 360 pixels in all three themes. The light, dark and high-contrast captures differed from their tracked baselines by 4,758, 4,809 and 5,641 pixels respectively. In a separate identical run against main, all three actual PNGs matched the candidate byte for byte. The light baseline and actual show the same denial and permission message with different heading wrapping and card height. Later visual assertions in those tests were not reached. |
| UAT and promotion | The readiness board, UAT defect flow, dry run and synthetic go/no-go workflow passed on desktop and phone. Actual business-owner UAT, UI baseline disposition, finance review and release approval are pending. A full hosted CI verdict is outstanding. |

[Baseline gates](main-gates.json) · [Main test results](main-tests.txt) · [Secret scan rerun](main-secret-scan.txt) · [Candidate gates](candidate-gates.json) · [Dependency audit](dependency-audit.json) · [Candidate workflows](candidate-browser.txt) · [Accessibility observations](accessibility) · [Restore checksums](restore.json) · [Staging rehearsal](staging-rehearsal.json) · [Visual comparison hashes](visual-control.txt) · [Light screenshot difference](screens/admin-backups-light-360-diff.png) · [Synthetic readiness board](screens/mobile-go-live-readiness-checklist.png)

For integration, the finance owner reviews PR #47 and the UI owner dispositions the three screenshot differences. The repository owner reviews the candidate and hosted checks before merging. Business and release owners record the UAT and promotion decisions. To roll back the W13 code independently of W11, revert `c96d06d3`. The W13 change requires no schema or data rollback. Synthetic databases, deployment artifacts and screenshots were produced in isolated test locations. [Release process](../../docs/erp/RELEASE.md)
