## Prompt 19 · 18 December 2026 · Keyboard and browser stability

**Keep [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) open until the exact candidate passes the required checks and independent review.** The preceding recovery checkpoint `checkpoint/ui-light-19-20261218-0713` matched `74b01909783a4fe5388a47f5df97d2c6dabfb820` on GitHub. The worktree was clean, secret scans passed before and after publication, and main and all 16 earlier Prompt 19 checkpoints were unchanged.

- **Previous PR run.** [Run 50244048384](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#final-hosted-results-for-50244048384) on `1a7b66627` completed with 28 passes, seven failures and two skips. All four unit shards, both calendar checks, all eight sweeps, security and first-attempt performance passed. The [eight numbered browser jobs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-50244048384.csv) recorded 4,003 passes, 10 failures and 586 skips. Shard 4 finished successfully. Nine failures involved stored screenshots and one involved the supervisor toolbox form. Verify failed. Package and staging rehearsal were skipped.
- **Form fix.** `182139b6c` closes lookup menus after Tab exits the control, handles a return to the field and prevents selection from stale results. Previously, typing KG and immediately pressing Enter could select ACRE. The regression checks the pending request, both saved units and the saved total. `7e1cc4716` isolates repeated shell scenarios. [All 16 repeat checks and 65 combined browser cases](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#keyboard-lookup-defect-found-during-the-uninterrupted-tablet-run) passed, with four existing device skips in the combined run. P712 passed on all three devices. Six visual comparisons confirmed the previous menus closed. The production build matched all 3,457 tested files and met the initial budget at 227.9 KB gzip. The eight locale import warnings remain.
- **Toolbox and memory.** [The toolbox fix](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#toolbox-supervisor-check-after-50244048384) checks the supervisor options response. A simulated HTTP 503 reproduced the old 30-second timeout. Its exact hosted cause remains unproven. Nine browser and 11 induction backend tests passed. [The full local tablet run](docs/erp/COMPLETION/UI-LIGHT-19-resumed/tablet-7e1cc4716.csv) had 561 passes, 16 skips and one failure after the browser stalled at the memory limit. The test browser was stopped and the remaining cases ran. [HSE context cleanup](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#hse-role-session-cleanup) subsequently passed 232 cases with eight project skips, including the failed case on all three devices. The complete 4,617-case inventory was unchanged. All 58 focused platform and security tests passed. Project lint, type checks, isolation and secret scanning passed on the cleanup at `8b438eb61`.
- **Blocked.** GitHub reported no reviews and no dependency manifests at 08:44 UTC. The dependency comparison returned HTTP 403. Check [repository security settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). The [18 published image findings](docs/erp/COMPLETION/UI-LIGHT-19-resumed/screens-50244048384.csv) match the prior run. The 87 populated comparisons remain approved. Preserve all stored screenshots pending [named independent review](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). Bring the verified PR head through full CI, including the shared control and role changes. Do not merge on a failed gate. Prompt 20 remains on hold.

## Prompt 19 · 18 December 2026, 07:13 UTC · Tablet replay complete

**[PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) remains open.** The verified checkpoint `checkpoint/ui-light-19-20261218-0656` matched `1a7b666278fc6dce25ddc138456583d5787d645e` on GitHub with a clean tree and two passing secret scans. Main and 15 earlier checkpoints were preserved.

- **Local replay.** [All 578 cases of the canceled GitHub tablet job](docs/erp/COMPLETION/UI-LIGHT-19-resumed/tablet-replay-50218790433.csv) were accounted for in three segments after two workspace interruptions. The replay had 561 passes, 16 existing skips and one failure. P086 and P571 passed. The failure was case 487 in the combined visitor security workflow.
- **Fixed in `7006a638c`.** The guard workflow now waits for the successful registration options request. The [controlled replay](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#tablet-replay-and-visitor-security) reproduces the original failure, passes with the fix and still rejects HTTP 503. All 27 ordinary visitor, patrol and security browser cases and seven server tests passed. Lint, types, isolation and the secret scan passed. Only a test changed.
- **Hosted observation.** At 07:10:58 UTC [run 50244048384](docs/erp/COMPLETION/UI-LIGHT-19-resumed/github-50244048384.csv) on `1a7b66627` had 14 passes, including all four unit shards, security and first-attempt performance. Dependency review failed. Nineteen jobs were active. This run predates the one-line security test change. Track acceptance by the full PR SHA.
- **Outstanding.** Confirm the exact candidate in full CI. GitHub still requires [dependency graph indexing](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and [a named independent review of the visual references](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). The approved 87 populated comparisons stand. No stored image was replaced. Do not merge until the reviews and required checks pass. Prompt 20 remains on hold.

## Prompt 19 · 18 December 2026, 06:56 UTC · Business development regression fixes

**[PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) remains open.** The last published checkpoint `checkpoint/ui-light-19-20261218-0339` matched `62d6666bc834a2bad21b963c5a4b0077f60da053`. Its secret scans passed and the working tree was clean. The remote comparison preserved main at `a5283084a6701cff8f5ef2b9a78a0351b887fb30` and the 14 older Prompt 19 checkpoints. The [evidence record](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#github-run-50218790433-on-62d6666bc) covers that GitHub run and the subsequent fix.

- **Local fixes in `ffae17345`.** P263, P267 and P268 now verify the actual filtered requests, confirmed move and refresh before checking the UI. [All three timeouts](docs/erp/COMPLETION/UI-LIGHT-19-resumed/bd-50218790433.csv) reproduced with 6.2-second delays and passed with the fix. A simulated 503 failed as intended. All 20 ordinary browser cases and 41 focused Node tests passed. Ten mobile cases used the existing project skip. Lint, type checking, isolation and the secret scan passed. The application, data schema, images, workflow and timing limits did not change.
- **Hosted results on `62d6666bc`.** All four unit shards and all eight separate sweeps passed. [Seven numbered browser jobs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-50218790433.csv) reported 3,439 passes, 12 failures and 570 skips. Nine tests concerned images and three concerned the business development pages. Job 4 ended with a cancellation error and no Playwright totals. A local replay had covered the first 384 of 578 cases at 06:55 UTC, with 370 passes and 14 project skips. Finish checking the remaining cases, especially P571.
- **Performance.** [Five p95 targets](docs/erp/COMPLETION/UI-LIGHT-19-resumed/performance-50218790433.csv) failed with zero request errors. A single [repeat on the same SHA](docs/erp/COMPLETION/UI-LIGHT-19-resumed/github-50218790433-retry.csv) passed. Six local experiments could not establish the hosted cause. A temporary event-processing change worsened event delivery at extreme load and is excluded. The aggregate verify job failed and package and staging rehearsal were skipped.
- **Blocked and pending.** GitHub reported zero dependency manifests, HTTP 403 on dependency comparison and no PR reviews. Check [dependency graph settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). The [18 image findings](docs/erp/COMPLETION/UI-LIGHT-19-resumed/screens-50218790433.csv) match the preceding run. The 87 approved populated views remain accepted. Keep stored references unchanged pending the [named second review](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). Verify the new PR head in full CI. Keep main untouched until the review requirements and both security and verify pass. Prompt 20 has not started.

## Prompt 19 · 18 December 2026, 03:38 UTC · PR verification pending

**Keep [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) open while acceptance is incomplete.** [Local recovery checkpoint](https://github.com/sahaainfra/ERP_SAP-CLS/commit/09bddd91d387b28a1db351f5f16d06fbace4c8c1) `checkpoint/ui-light-19-20261218-0322` matched `09bddd91d387b28a1db351f5f16d06fbace4c8c1` on GitHub. The working tree was clean, both secret scans passed and all 13 earlier Prompt 19 checkpoints and main were unchanged. The current update adds the final hosted records for the preceding PR head.

- **Verified locally.** The entry below covers the four functional failures, the separate tablet company-code fix, 120 successful business cases and performance measurements. See [complete evidence](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#regression-work-after-github-run-50203734768).
- **Earlier GitHub result.** [Run 50203734768](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#github-run-50203734768-on-d92a90880) finished on `d92a908800ee9cb6479b8ec983503b4bea7ea7dd`. All four unit shards and all eight separate browser sweeps passed. The eight numbered jobs recorded 4,000 passes, 13 failures and 586 skips. Nine failures concerned images and four concerned functionality or test setup. The three earlier P559, QA and search failures did not recur. The hosted performance job passed a single repeat with identical source and limits. Verify still failed. Package and staging rehearsal were skipped.
- **Blocked.** GitHub dependency review requested the [dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Zero manifests and zero PR reviews were visible. A second named reviewer must inspect the relevant images and record approval under [E2E evidence §3](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). The [18 image findings](docs/erp/COMPLETION/UI-LIGHT-19-resumed/screens-50203734768.csv) are a subset of the visual work. The prior approval of the 87 populated comparisons stands. No reference image has been changed.
- **Next verification.** Check the fresh full workflow by the exact PR head after publication. Confirm P086, P290, P571 and P724 in particular. Preserve failures and verify both security and the full verification gate on the merge candidate. Keep main and previous checkpoints intact until acceptance. Prompt 20 remains on hold.

## Prompt 19 · 18 December 2026 · Local fixes through 20c29850f

**Local checks passed for the changes. Hosted acceptance remains open.** The [regression record](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#regression-work-after-github-run-50203734768) covers the fixes, controlled failures and measurements. The application, database, dependency versions, stored images, CI workflow and acceptance thresholds have not changed since the last verified application at 517c03d84.

- **Fixed locally.** P086 now seeds the dashboard in one write transaction. P571 checks both denied roles before changing the flag. P724 waits for the mobile menu to settle before enforcing 44 px. P290 checks the approved tender response, successful creation and exact new draft. Setup now rejects an unexpected service failure on an expired credential. The precise hosted P290 cause is unconfirmed because GitHub withheld the log and artifact. GitHub failure diagnostics include source locations and performance distributions without disclosing response contents.
- **Verified.** The [combined run](docs/erp/COMPLETION/UI-LIGHT-19-resumed/all53-cases.csv) passed 193 browser cases with 11 existing device skips. All 120 payroll and close-out cases passed, including P691 and P712. The two focused Node runs passed 25 and 41 tests. All 4,617 cases were accounted for in CI discovery. A fresh production build matched all 3,457 files in each browser environment. Lint, type checking, isolation, the bundle budget, npm audit and secret scanning passed. [Performance at 20c29850f](docs/erp/COMPLETION/UI-LIGHT-19-resumed/performance-20c29850f.csv) passed 16 journeys with 3,352 requests and zero errors.
- **Visual verification.** Separate tablet company codes fixed three HTTP 409 failures in combined runs. The six registry sweeps matched the 522 previous local captures and three portal workflows matched nine earlier captures. These are repeatability checks. SUPADM sees denials in the registry. The actual stored references still fail six AI Features tests and three portal tests. Preserve the original approval for 87 populated screens and require [independent GitHub baseline review](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). No approval was assumed.
- **At 03:20 UTC** the [run on d92a90880](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50203734768) had 25 successful jobs, 7 failures and two running browser jobs, 2 and 5. All four unit shards and the eight full-site sweeps passed. Keep [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) open. Finish recording that run, repeat the failed performance job on its exact commit if possible, and then publish the corrections to the PR. The dependency graph had zero indexed manifests. Check [repository settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Main and previous checkpoints are preserved. Prompt 20 has not started.

## Prompt 19 · 18 December 2026, 02:26 UTC · CI in progress

The tested head of [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) is `d92a908800ee9cb6479b8ec983503b4bea7ea7dd`. Its matching checkpoint `checkpoint/ui-light-19-20261218-0144` was verified by remote ref lookup and a clean worktree. The secret scan passed both before and after publication. All 11 earlier Prompt 19 checkpoints and main remained unchanged. This entry and the two new result tables are documentation only. Keep the active workflow on its tested commit.

- **Passed.** At the [recorded observation](docs/erp/COMPLETION/UI-LIGHT-19-resumed/github-50203734768.csv), 20 GitHub jobs had succeeded including all four unit shards, combined unit/API/static checks, security, client build, CodeQL, deployment rehearsal, all three UI sweeps, accessibility, crawl and browser shard 7.
- **Failed.** [Dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50203734768/job/154831066109) requested the dependency graph. The dependency comparison API returned HTTP 403. [Performance](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50203734768/job/154831066103) reported navigation at 328.38 ms against 300 ms, site punches at 1,479.52 ms against 500 ms and sample documents at 1,752.73 ms against 500 ms, all at p95 and with zero errors. GitHub denied the full artifact download.
- **Local measurements.** [Three smoke runs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/performance-50203734768.csv) on this commit passed all 16 journeys each. The standard, CPU-profiled and two-CPU runs made 4,218, 4,734 and 4,296 requests respectively with no errors. The hosted slowdown remains unexplained. The first three rows of the table use the hosted step start time and only the measurements reported in the annotations. The original limits remain in force.
- **Pending.** Twelve jobs were running. Recheck [workflow 50203734768](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50203734768), particularly browser shards 2, 3 and 5, before relying on the local fixes. GitHub refused a request to repeat the performance job while the workflow was active. Recheck after completion and retain both attempts. The [dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and named independent image review remain open. No PR review is recorded. Keep the PR open while checks are red. Prompt 20 has not started.

## Prompt 19 · 18 December 2026, local recovery after run 50152888769

**Open on [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172).** The original branch `checkpoint/ui-light-19-20261217-0247` still resolves to `fafdc87cb7d262276a6264c62f72c897448da9d5`. The working branch is `resume/ui-light-19-fafdc87`. Main was last checked at `a5283084a6701cff8f5ef2b9a78a0351b887fb30`. Preserve all old checkpoints. Prompt 20 is on hold.

- **Passed locally.** [Evidence and controls](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#reproduction-and-fixes-on-18-december) cover commits `d507c7585` and `d1cafb2ff`. The QA inspection lookup handles one reset on a read, P559 honors one server-directed export delay, and search waits for authorized analytics with distinct test companies. The three browser specs passed 20 cases with one existing device skip. All 57 focused Node tests, lint, TypeScript and isolation passed. The API test checks that the shared export limit is enforced. All 15 HSE cases and a separate 12-case burst passed, including a real HTTP 429 followed by the correct filtered download. Application code and all stored UI references are unchanged since 517c03d84.
- **Failed on the previous PR head.** [GitHub run 50152888769](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#final-github-results-for-517c03d84) on `517c03d84b890b2e4865ccae7f8c3967a346996c` ended with 28 successful jobs, 7 failed and 2 skipped. All four unit shards and all eight browser sweeps passed. The numbered browser jobs reported 4,001 passed, 12 failed, 586 skipped. Three functional failures were investigated above. Nine visual failures remain open. Verify failed. Package and staging rehearsal did not run.
- **Blocked.** The [17 image findings](docs/erp/COMPLETION/UI-LIGHT-19-resumed/screens-50152888769.csv) include five differences and twelve missing references. A named independent GitHub review is still required under [§3](docs/erp/E2E_EVIDENCE.md). Approval of the 87 populated pairs stands. The AI registry images show SUPADM permission refusals. Do not treat them as populated screens or grant additional access to clear a test. GitHub dependency review reported an unsupported dependency graph and zero manifests were visible. Check [security settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) with the repository owner.
- **Pending.** Verify the next full CI run against the new PR head, especially browser shards 2, 3 and 5. Resolve and review the remaining images, rerun dependency review once indexed, and check the complete verify gate before merging. The previous local build and performance results below are tied to their original commit.

## Prompt 19 · Verified local results, 17 December 2026 at 21:35 UTC

**Local pass, GitHub still open.** Tested [517c03d84b890b2e4865ccae7f8c3967a346996c](https://github.com/sahaainfra/ERP_SAP-CLS/commit/517c03d84b890b2e4865ccae7f8c3967a346996c), published as `checkpoint/ui-light-19-20261217-2041` and [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172). [Verification records](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#local-verification-of-517c03d84) include the interrupted attempts and corrected reruns.

- All four service shards passed 2,408 tests without skips. Shard 4 was restarted in full after interruption. All 31 changed files passed coverage, all 26 static and integration gates passed and 5,492 release checksums were verified. All 120 browser cases including P712 and all 87 populated comparisons passed. Both 16-journey performance runs passed, with 12,920 requests and zero errors.
- [Hosted workflow 50152888769](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50152888769) passed all four unit shards, combined checks, the three UI sweeps, accessibility and performance. Shard 7 passed after isolating tracker state. Shard 1 reported three AI Features screenshot differences. Dependency review reported the dependency graph was unavailable. Other jobs were still running at this observation.
- Keep the separate named review under [E2E evidence §3](docs/erp/E2E_EVIDENCE.md) open. The earlier owner approval covers the original 87 populated comparisons. No stored image or access policy was changed to clear a check. Do not merge on red or start Prompt 20.

## Prompt 19 · Work Management fixes, 17 December 2026

**Corrected source and tests** `a98cc4fbd302f97c62181c2aa2ad32a7930cd5fa` with unchanged runtime from `3bf61ae49ebbab6368887132e8bdaab7d3cb0c07`. The migration tracker browser suite passed all six applicable tests with three existing device skips after isolating global sign-off state. The first attempt to recapture the full set of 87 screens at this revision timed out at server startup. A new run is required. [Evidence and prior failures](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#work-management-integration-fixes-at-3bf61ae49) cover the current integration. The earlier 20:07 checkpoint remains intact.

- The Work Management tracker, token checks and fixture types are fixed. The 32 focused tests, schema lint, migration round trip, type check, lint on touched files, production build, installability and size budget passed. The preview checks passed on all three device sizes with IAM and without exposing the restricted route in ordinary navigation. Eighteen additional populated screen comparisons had a maximum difference of 0.0056%.
- The initial integrated build passed all 120 close-out and payroll browser checks and all 87 populated comparisons. GitHub run 50146214777 failed on units 2 and 4, restricted preview access in the UI audits, and dependency review. Recheck the full hosted suite after the fixes. Only accept complete verification from the corrected source. Earlier runs and intermediate failures remain in the report.
- Still open at this point are renewed end-to-end verification, all service shards, release checks, timing checks, [GitHub dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and [independent named visual review](docs/erp/E2E_EVIDENCE.md). The earlier approval of the 87 populated pairs stands. Preserve all reference images until the named review is recorded. Keep PR #172 open and Prompt 20 on hold while any required gate remains red.

## Prompt 19 · Integration check, 17 December 2026 at 20:06 UTC

**Source** `94f20337767ea960cf4689ada9b2d3437f56b247` includes the new main from PR #173 (`a5283084a6701cff8f5ef2b9a78a0351b887fb30`). The merge occurred on the working branch only. [Recovery evidence](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#recovery-at-7cf60890a-before-integrating-pr-173) includes full shard and browser results, failures and retests.

- **Verified before PR #173.** All four service shards passed 2,407 cases, zero skips. P712 passed in two 120-case browser runs. All 87 populated views were within tolerance. Control-tower filtering now uses the existing index for two fixed ranks. The latest shared browser rerun passed 101 cases with seven device skips after one intermittent activation failure. The delayed BOQ and toolbox failures passed after correction.
- **Integration.** [Run 50109499911](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50109499911) at 74687d5b1 passed all four hosted unit shards and combined checks, but failed on screenshots, two browser interactions, performance and dependency review. Local delayed reproduction verified the toolbox and notification fixes. All eight applicable notification cases passed with seven device skips. The new main introduced a missing preview permission, stale inventories and an English text increase. All 26 targeted tests and six registry checks now pass. npm audit found zero vulnerabilities after the semver update. Production build, installability and bundle checks passed.
- **Still open.** Recheck the final integrated commit in GitHub and locally. The first integrated shard started before the permission fix and reported the old failure. Keep the earlier performance and activation misses in the record. Obtain named independent visual approval under [E2E evidence §3](docs/erp/E2E_EVIDENCE.md) and enable the dependency graph in [GitHub settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Do not promote access refusals, change comparisons, merge with red checks or start Prompt 20.

## Prompt 19 · Local verification at b6a113b2a, 17 December 2026

**Working source** `b6a113b2ae59b181b6f475c92f882cfa9ccf327e`. [Run details and failures](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#verification-at-b6a113b2a) · [Browser results](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-recovery.csv) · [Shards](docs/erp/COMPLETION/UI-LIGHT-19-resumed/service-shards.csv) · [Coverage](docs/erp/COMPLETION/UI-LIGHT-19-resumed/coverage-b6.csv) · [Static regression](docs/erp/COMPLETION/UI-LIGHT-19-resumed/static-b6.csv) · [Build checks](docs/erp/COMPLETION/UI-LIGHT-19-resumed/build-b6.csv)

- **Changes.** Document review now locks decisions until a new record version arrives. The reason survives reload. P735 checks the lock, rejection and updated record. Other fixes cover connection resets in HSE fixtures, offline conflict handling in P082, independent worker coverage and a signed-link test that sometimes left a valid signature unchanged. The prior scheduled backup, payroll, DPR and cleanup fixes remain in place. No change to permissions, schema, stored visual references or acceptance limits.
- **Verified locally.** All 2,407 cases passed with no skips across the four coverage shards, using PostgreSQL, ClamAV and MinIO. All 21 gated files and 26 static checks passed. The latest production build passed 120 of 120 close-out and payroll workflows including P712 on all three devices. All 18 AI and gate cases passed. All [87 populated views](docs/erp/COMPLETION/UI-LIGHT-19-resumed/populated-after-ai.csv) passed automated checks. Both builds, installability, bundle limits and 5,470 package checksums passed. Both final [performance runs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/snapshot-load.csv) passed 16 journeys with zero request errors, including during a verified scheduled backup.
- **Hosted work remains.** The [full PR run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50083979615) is for the earlier `a251ad45f` checkpoint. All four hosted unit shards passed. At 16:25 UTC 25 jobs had passed, six failed and three browser jobs were active. Recheck shards 2, 5 and 8 and verify the newer source on [PR 172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172). GitHub still reports no dependency manifests or PR reviews. The dependency graph needs to be enabled in [repository settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). The 657-entry archive `Prompt19-review-b6a113b2a.zip` contains the latest 87 populated captures and earlier shared and registry comparisons. The 531 denied-page renders are not suitable for promotion. Independent named review of proposed baseline changes is required under [§3](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot). No merge or Prompt 20 work.

## Prompt 19 · Resume after 11:23 UTC, 17 December 2026

**Working source** `e6be11e5c4bdbf113bb316626f30651cf0c1abf0` includes the scheduled backup fix and the updated workflow checks. [Reproductions](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#recovery-after-0d7c18e56) · [Browser cases](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-recovery.csv) · [Load measurements](docs/erp/COMPLETION/UI-LIGHT-19-resumed/snapshot-load.csv) · [All jobs on the previous PR head](docs/erp/COMPLETION/UI-LIGHT-19-resumed/github-50041511651.csv)

- **Passed locally.** All 35 targeted backup, restore, scheduler and catalogue cases. All 16 performance checks passed during an overlapping verified snapshot after four missed p95 targets on the previous code. Payroll notice and tablet DPR failures reproduced and passed with the same delays after the fixes. Registry cleanup checks the restored data. All nine shell theme and viewport tests passed. Lint, TypeScript and isolation passed.
- **Verification in progress.** The previous service-enabled suite finished at 2,404 passes with no skips. The new run started on f926b9d78 with PostgreSQL, MinIO and ClamAV. The combined browser report shows 54 passes, three existing skips and no failed tests. A rerun will confirm the standalone exit status.
- **GitHub.** [Run 50041511651](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50041511651) on `0d7c18e56` had 28 successful jobs, seven failures and two skips. All four unit shards and performance passed. The [eight numbered browser jobs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-50041511651.csv) reported 3,996 passes, 13 failures and 584 skips. Verify the fixes on [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172). The remaining visual problems include AI Features, the tablet header and supplier portal references. The GitHub dependency graph setting still needs attention. Independent baseline approval is outstanding. Keep the checkpoint, main and visual references unchanged pending verification. Prompt 20 has not started.

## Prompt 19 · Recovery after the 10:08 checkpoint, 17 December 2026

**Source** `ac3e02413fee65ce8fbc93a9ffdb78d143002ed8` follows [checkpoint 10:08](https://github.com/sahaainfra/ERP_SAP-CLS/tree/checkpoint/ui-light-19-20261217-1008). [Reproductions and results](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#github-failures-and-local-reproductions-after-650affd6e) · [Per-test browser results](docs/erp/COMPLETION/UI-LIGHT-19-resumed/ci-reproductions.csv) · [Service tests](docs/erp/COMPLETION/UI-LIGHT-19-resumed/service-verification.csv) · [Prior GitHub job outcomes](docs/erp/COMPLETION/UI-LIGHT-19-resumed/github-50022394959.csv)

- **Fixed and checked locally.** A connector configuration probe no longer hides the last failed sync's provider message. HSE download URLs remain available when the browser defers the click and are released 30 seconds later. Restoring the header's link weight matched all three desktop references byte for byte. Schedule approval, induction, webhook delivery, legacy comparison, work authorisation and cross-device fixtures were corrected. Joint runs completed with 39 passes, 45 passes with three device-specific skips, 12 passes and five P559 passes with one skip. Keep the unchanged assertions and reference images.
- **Local checks.** The initial Node suite had 2,385 passes, one failed catalogue coverage check and 17 service skips. The three omitted visual test mappings are now present. The unchanged catalogue checks pass and every skipped case passed separately with real services. A full service-enabled rerun is in progress. Lint, type checking, isolation audit, builds, installability and size budgets passed.
- **Visual evidence.** All [87 populated rechecks](docs/erp/COMPLETION/UI-LIGHT-19-resumed/populated-recheck.csv) were within the diagnostic limit. The updated external archive contains 657 cases. Its hashes and viewer were verified. The 531 registry captures are access refusals. They do not establish what a user with permission sees.
- **Still open.** [GitHub run 50022394959](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50022394959) completed on `b5c3c80c3` with 24 passes, 11 failures and two skips. All four unit shards passed. The [numbered browser jobs](docs/erp/COMPLETION/UI-LIGHT-19-resumed/browser-50022394959.csv) had 17 failures. The hosted tablet header mismatch remains unconfirmed locally. AI Features and supplier portal comparisons are red, and many tablet references are absent. Changing references requires independent named review under [the project rules](docs/erp/E2E_EVIDENCE.md). Dependency review needs GitHub repository settings access. Verify the next [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) run, including performance, and obtain independent review before merging. No changes to main or historical checkpoints. Prompt 20 has not started.

## Prompt 19 follow-up · 17 December 2026, 10:08 UTC

**Code** `ec687bdcce23a2764bb8f4d0cfb02be3b4d81a57` follows [verified checkpoint 09:37](https://github.com/sahaainfra/ERP_SAP-CLS/tree/checkpoint/ui-light-19-20261217-0937) at `b5c3c80c33f37ab8bbd434f1a34882202a063b23`. [Results and reproduction notes](docs/erp/COMPLETION/UI-LIGHT-19-resumed/README.md#visual-checks-and-workflow-rerun-after-b5c3c80c3) · [Workflow attempts](docs/erp/COMPLETION/UI-LIGHT-19-resumed/workflow-refresh.csv) · [648 image comparisons](docs/erp/COMPLETION/UI-LIGHT-19-resumed/screen-checks.csv) · [Smoke results](docs/erp/COMPLETION/UI-LIGHT-19-resumed/smoke-refresh.csv)

- **Passed locally.** Reproduced the empty visual selection and two payroll loading races, corrected the checks and verified the failure cases. All 120 workflows passed on the reruns, including P690, P691, P697 and P712. All 87 populated screens matched the approved dimensions and headings and were within the diagnostic comparison limit. The 16 CI lists account for all 4,611 cases. The inventory alone does not verify execution.
- **Performance.** The background search job now yields between committed batches. A 5,000-row repair first allowed other work after 100 rows. Search results matched in six trials. All 51 targeted tests and three sets of 16 local load checks passed. Full lint, type checking, isolation, CI and production client builds, installability and size budgets passed.
- **Failed or missing.** Of 522 registry captures, all were access refusals under SUPADM. The 135 existing references differed and 387 were missing. All shell and list checks passed. Three supplier portal comparisons failed at sign-in. Across the full portal flow six images differed and three were missing. The user approved the earlier 87 business pairs. Named independent GitHub approval is still required for stored baseline changes. No stored PNG, mask, threshold, schema or permission changed.
- **Pending.** The [PR run on b5c3c80c3](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50022394959) had four green unit shards and 18 passed jobs overall. Performance failed for employees and approvals before the search fix. Dependency review requires the administrator to check the repository graph. Fourteen jobs were running at 10:07 UTC. Finish the local Node suite and reconcile hosted failures. Preserve the active run before advancing [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172), then verify its new head. Main and previous checkpoints remain unchanged. Prompt 20 is on hold.

# Prompt 19 recovery · 17 December 2026

**Earlier code at 09:37** `796da1f4f4f6967e634385449bd7e9813cfd302a` follows verified checkpoint `checkpoint/ui-light-19-20261217-0929` at `7bb2f1476b9bcc6c5828c3de35f4483a54f2859e`. [Keyboard, workflow and loading evidence](docs/erp/COMPLETION/UI-LIGHT-19-resumed/loading-checks.txt) · [Desktop and phone measurements](docs/erp/COMPLETION/UI-LIGHT-19-resumed/speed-recheck.csv)

- Fixed reproducible focus loss in Daily Progress Report navigation during state updates. Preloaded two existing font weights to stabilize control widths. Added HTTP checks to the tracker, filter and finance workflows. Build, bundle budget, changed-file lint, type check and isolation audit passed.
- The latest targeted browser run had 23 passes and two existing device skips. All six English and Hindi keyboard cases passed. Thirty speed visits had no overflow. The worst post-ready shift was 0.005138 and the slowest median to a usable control was 715 ms. The server results below still apply to the unchanged server code.
- [Run 50007965516](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50007965516) finished with 26 passes, six failures including verify and five cancellations including E2E 2, 5 and 8 when the PR advanced. Their available annotations are preserved. [Run 50021170181](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50021170181) passed security and failed dependency review before this follow-up. Verify the latest PR commit on GitHub, including all test jobs and performance. Dependency graph support and a named independent visual review remain unresolved. No visual baselines were replaced. Main and earlier checkpoints remain unchanged. Prompt 20 is on hold.

**Earlier fixes, 09:29 UTC.** Code commit `850d852e5ead9258b39bb651b875bfa3762f9896` follows checkpoint `checkpoint/ui-light-19-20261217-0911` at `4b670e0b72f60ee56a3019e137f32d96ecf5e89d`. [Results and failure reproductions](docs/erp/COMPLETION/UI-LIGHT-19-resumed/bug-fixes.txt) · [Updated CI inventory](docs/erp/COMPLETION/UI-LIGHT-19-resumed/lanes-850d852e5.csv)

- Reproduced and fixed lost preferences during initial loading and stale navigation after label retirement. Indexed route matching and batched flag reads preserve selection and scope. The attendance fixture waits for the seeded day. Each language project creates its own company.
- All 82 affected server checks passed. Nine browser checks passed across three devices including P712, P691 and the new regression. The combined language and attendance run passed eleven checks with one existing project skip, including three repeated preference checks. Local smoke passed 16 checks. Navigation and session p95 were 19.06 and 11.51 ms. Build, budget, lint, type check and all 5,333 route declarations passed. All 4,611 cases are accounted for in the job lists. Full execution on this revision is pending.
- Run 50007965516 on earlier commit `5b3c9a563` had 26 successes including all four unit shards and security, five failures (E2E 1, 3, 4, performance and dependency review) and three running jobs (E2E 2, 5, 8). Dependency review reported unsupported dependency graph access. The repository returned zero indexed manifests and HTTP 404 for SBOM. Verify the GitHub settings and all checks on the updated PR before merging. The separate named visual review is outstanding. No baselines, thresholds, permissions, business rules or schema were changed. Prompt 20 remains on hold.

## Previous recovery at 09:11 UTC

**Earlier recovery.** Source branch `checkpoint/ui-light-19-20261217-0247` was fetched and matched `fafdc87cb7d262276a6264c62f72c897448da9d5` exactly. Development resumed on `resume/ui-light-19-fafdc87`. The code at that recovery point was `bc21c2fe90ae257ca1e324a876e28adf0f4a713f`. Preserve all previous checkpoints. This is a recovery point with open checks. Prompt 20 has not started.

[Evidence, reproduction instructions and run history](docs/erp/COMPLETION/UI-LIGHT-19-resumed/) · [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172) · [GitHub checks at 5b3c9a563](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/50007965516)

- **Verified locally.** Installed dependencies on Node 24.22.3 and npm 11.19.1. The production build, budget, lint, typecheck and secret checks passed. The complete Node suite passed twice after the rehearsal repairs with 2,379 passing, 17 local service skips and no failures. PostgreSQL, MinIO and ClamAV have hosted checks. The isolated deployment and rollback rehearsal passed 3,454 requests with zero failures. No production database, keys, business rules, permissions or schema changes were required.
- **Close-out and payroll.** P712 now waits for navigation data before checking the denial and hidden menu entry. P691 verifies focus return before exercising keyboard navigation. All 120 cases passed across three devices, including a complete desktop repeat after a later P710 connection reset. This is targeted evidence across revisions, not a green full suite on the latest SHA. The subsequent full stable-build registry run passed the checklist including three widths and the axe audit. The mobile scoped audit, cold measurements, speed results and before/after hashes are preserved.
- **Additional corrections.** Fixed submission during the GST reload, rehearsal response ordering, phone header movement, Object Page busy semantics, risk lookup target sizing and several stale fixture, menu and request-timing assumptions. The eight workflow shards and eight separate sweeps enumerate the same 4,608 Playwright cases with the same gate and time limits. Both old runs timed out on 2, 3, 5 and 8. The split runs completed without those two-hour cancellations.
- **Open checks.** The user approved the 87 populated pairs. No independent named baseline approval has been submitted to GitHub. Stored desktop images differ, tablet references are missing and close-out routes lack desktop coverage. Follow docs/erp/E2E_EVIDENCE.md §3 before any baseline proposal. Do not rebaseline denial states without checking intended access. Preserve all visual thresholds.
- **Merge blocked.** At 09:11 UTC run 50007965516 was still in progress with dependency review, performance smoke and E2E 1 already red. The P120 correction is newer than that run. The GitHub dependency graph needs administrator attention. Navigation and session smoke failed on GitHub despite passing locally. Check the latest job outcomes, resolve remaining hosted failures, obtain the separate review, and require successful verify and security on the exact PR revision before merging. No exception was used. Main remains unchanged.

The remainder is the historical handoff as received.

# Prompt 19 · Project close-out and payroll

## Paused checkpoint · 17 December 2026, 02:48 UTC

**Start here.** Development stopped at the user's request on `checkpoint/ui-light-19-20261217-0247`. The last code commit is `17c3c5323b55f8d8c6eb0288b4d000f15999f596`. This checkpoint includes four follow-up commits beyond [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172), which remains open at `dd179078087cb40a1b9a91f06516f9259f5fa087`. Main was `73fabd4e8b0045f4cb3259edfffebea69341a587`. The PR branch and main were left alone during the pause. Earlier completion and test notes below describe previous builds.

### Goal, scope and decisions

Finish the light UI for 14 project close-out and 15 payroll pages. Preserve permissions, business rules, calculations, workflows, schema and API behavior. The pages, responsive controls, forms, localized strings and mobile action tests are implemented. The user authorized broader UI fixes and test repairs in separate commits. Keep Prompt 20 stopped. Keep the full CI suite enabled. Merge only after GitHub reports both `verify` and `security` successful on the exact PR head. Do not approve or replace visual references without the independent review in [E2E evidence §3](docs/erp/E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot).

The PR already includes the catalogue test mapping from #171, Vite security update, export debounce repair, reserved task counters, body font preload, isolated fixtures, updated mobile and sorting interactions, finance probe waits and the clean-installation integrity check. See [regression notes](NOTES-ui.md#pr-172-regression-follow-up). The checkpoint adds the following changes.

- `49296e8d0` isolates engineering companies by device and waits for both drawing scans to show Clean before submission. Delaying the second scan by five seconds reproduced the missing right-hand comparison on mobile. The revised test passed with the delay and all six engineering cases passed under normal timing. The delay existed only in a disposable copy.
- `51f595f3a` uses bounded Retry-After handling for synthetic attendance and disciplinary setup in `e2e/hr-seed.js`. It retains the same user and idempotency key. Normal actions and denial assertions still fail immediately. Both affected desktop cases and all four setup unit checks passed.
- `1afca32d6` waits for the subcontractor bill to reach POSTED before opening the invoice hub in `e2e/bill-hub-p631.spec.js`. Approval and posting are separate events. The original PAYABLE and amount assertions remain.
- `17c3c5323` keeps the press animation in `src/client/styles.css` while changing primary button text and background together. The first CSS attempt lost to a more specific selector. The corrected rule raised the minimum sampled enabled contrast from 1.103 on mobile to 4.81 across 51 samples on three devices. No business logic, stored images, test thresholds or CI gates changed.

### Evidence and remaining failures

[Checkpoint evidence](docs/erp/COMPLETION/UI-LIGHT-19-checkpoint/) contains selected CSV results. The hosted job and failure tables are a point-in-time snapshot. The focused table records the last result for each of 87 distinct cases across multiple local batches. These do not constitute a complete suite on the checkpoint.

- On `dd1790780` the last complete close-out and payroll results were 120/120 after retrying a desktop HTTP connection reset and repeating the full desktop set. The deployment rehearsal under concurrent local load had eight connection resets in 2,437 requests and the performance smoke missed six thresholds. Isolated reruns passed, with 3,565 rehearsal requests and zero failures, and session p95 of 15.93 ms. All 42 viewport checks showed zero overflow. The 24 shell comparisons were within 1%. All nine AI Features captures differed beyond 1%. The old SYSADM and current SUPADM fixtures show different access-denied screens. These captures cannot verify authorized AI content. Of 738 selected routes, the Git inventory lacks 5,985 tablet images, including 135 for the 15 selected Prompt 19 routes. No reference was promoted.
- On the last client build, lint, typecheck, production build, bundle budget (227.0 KB gzip, largest script 171.7 KB) and secret scanning passed. The unmodified billing withdrawal, invoice hub and shell specs passed 15/15 across desktop, tablet and mobile.
- **The newest workflow run is incomplete.** On `17c3c5323` desktop passed 29 cases. P712 at `e2e/close-p709.spec.js:171` failed waiting five seconds for `no-permission` in the denied helper at line 18. The cause is unconfirmed. The pause interrupted P691 at `e2e/pay-p691.spec.js:23`. Nine further desktop cases and the two other devices did not run on this build. See [partial results](docs/erp/COMPLETION/UI-LIGHT-19-checkpoint/partial-workflows-17c3c5323.csv). No full Node or GitHub run was completed for the four new commits.

### Jobs and resumption

All local commands stopped. The incomplete Playwright run and test inventory cannot resume in place. Restart them with fresh test data. At 02:48 UTC [GitHub Actions run 49954844383](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49954844383) on the earlier PR head was still running shards 2, 3, 5 and 8. It continues independently. Security, both clock runs, unit checks and the client build passed. Shards 1, 4, 6 and 7 failed. Performance smoke recorded session p95 of 304.96 ms against 300 ms. The deployment rehearsal failed and its detailed hosted log was inaccessible. Dependency review was unavailable. Verify had not passed. Recheck GitHub for final results before making any decision. Completed GitHub jobs can be rerun, but results on that revision cannot validate this checkpoint.

1. On authorization to resume, fetch this checkpoint and verify the published SHA. Create a fresh work branch from it. Check `gh pr view 172` and `gh run view 49954844383`. Reconcile new PR commits before any later push.
2. Use a full checkout with ample free space, Linux, Node 24.22.3, npm 11.19.1 and Chrome or Chromium. Run `npm ci --no-audit --no-fund`, `NODE_ENV=production npm run build` and `npm run erp:bundle-budget`. Set `PW_EXE=/usr/bin/chromium` for `playwright.local.config.js`. Use disposable SQLite stores only. The Playwright servers recreate their databases. No production secrets are needed. The previous workspace had about 54 MB free after moving temporary Playwright cache files. Listing tests on disk hit ENOSPC and a memory-backed inventory retry stopped at the pause. Temporary builds, local configuration and logs are excluded.
3. First rerun `PW_EXE=/usr/bin/chromium npx playwright test -c playwright.local.config.js --trace off --project=desktop e2e/close-p709.spec.js:171 e2e/pay-p691.spec.js:23`. Diagnose the P712 refusal without weakening permission checks. Repeat all 13 workflow specs with `e2e/close-*.spec.js e2e/pay-*.spec.js` per project. Run lint, typecheck, `ERP_TEST_TIME_FACTOR=3 npm test`, the deployment and performance checks in isolation and the secret scan. Reconcile the final hosted failures, arrange independent screenshot review and revalidate the actual PR head before merging.

## Earlier Prompt 19 history

The user requested the light UI pass across 29 existing routes, with the financial figures, workflows, permissions, API and schema preserved. Work started from verified `checkpoint/ui-light-18-20261216-1518` at `e075bf443c653e72093b31a526825aafc7f41645`. After #170 merged separately, branch `ui-light-19-close-pay-e075bf443` fast-forwarded to `73fabd4e8b0045f4cb3259edfffebea69341a587`. Prompt 18's independent visual review and historical CI notes below are retained for context.

See [Prompt 19 notes](NOTES-ui.md#prompt-19--project-close-out-and-payroll--16-december-2026) and [203 layout checks](docs/erp/COMPLETION/UI-LIGHT-19-layout.csv). All 29 pages opened with fixtures. Changes cover close-out cards, checklist progress and actor display, safe table tools, payroll cards and controls, translations and mobile menu interactions in four workflow specs. No backend changes are part of Prompt 19.

## Verification and resumption

Implementation commit `a009578ec1e4f838eeb07e9cabccbe4b368b8803` was pushed and verified on GitHub. [All 120 workflow cases](docs/erp/COMPLETION/UI-LIGHT-19-workflows.csv) passed on the final build. Lint, typecheck, secret scan, production build, bundle budget, the 755-page mobile crawl and the scoped accessibility, page and UI audits passed. Cold Fast 3G median ready times were 4.31 s for payroll compliance, 4.42 s for handover and 5.07 s for project closure. The route skeleton took 2.61 to 3.17 s. See the notes for timings, test setup and the outstanding visual and performance issues.

**Verification remains open on [PR #172](https://github.com/sahaainfra/ERP_SAP-CLS/pull/172).** The original local Node run had 2,376 passes, one catalogue failure and 17 service-dependent skips. The test mapping from #171 was cherry-picked as `1e7d72fa0`. The Vite 8.3.7 lockfile patch in `e0d13b3a2` addressed GHSA-p4f5-76q4-ffq7. The [full GitHub run on that revision](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49932527108) passed security, the Node shards, both clock runs, the service integrations and the client build. Five browser shards failed and three exceeded two hours. GitHub identified 41 distinct failed cases, including 18 also reported on the base commit. None were in the 13 close-out and payroll workflow specs. The separate dependency review was unavailable. Check the repository's Dependency graph configuration with an administrator.

The user authorized broader UI and test repairs as separate commits on #172. See the [follow-up notes](NOTES-ui.md#pr-172-regression-follow-up) for changed areas and local evidence. Keep the full-ci label and the existing comparison thresholds. The user declined a merge exception. Check the current head and both `verify` and `security` on GitHub before merging. Prompt 20 remains stopped.

- Node 24.22.3, npm 11.19.1 and Chromium 156 on Linux. In a clean checkout with sufficient space run `npm ci --no-audit`, `npm run lint`, `npm run typecheck`, `ERP_TEST_TIME_FACTOR=3 npm test`, `NODE_ENV=production npm run build` and `npm run erp:bundle-budget`. Use disposable test databases only. The E2E server recreates its SQLite database. Production credentials are unnecessary.
- Generate the ignored report with `npm run ui:coverage`. Extract the 29 routes and 19 distinct specs from its Prompt 19 rows, preserving existing inspection ticks separately. Use the repository Playwright configuration and one worker. Run the 13 close and pay workflow specs on desktop, tablet and mobile. For the sweeps, set PAGES_ROUTES_FILE, MAN_ROUTES, A11Y_ROUTES and VISUAL_ROUTES_FILE to an absolute file of the routes, one per line. The global phone crawler always opens the full registry. Run `UI_SHOTS_ROUTES="$routes" UI_SHOTS_TAG=19-after npm run ui:shots` with the same route file. Use a full checkout for reference comparisons.
- The workspace was nearly full. Local Playwright ran with the system Chromium and isolated memory-backed builds. The original local configuration allowed 150 seconds per test, 25 seconds per expectation and 30 seconds per action. The follow-up used playwright.local.config.js with the repository assertion and action timeouts, system Chromium and isolated server ports. The run used existing e2e fixtures, development headers and disposable SQLite stores. Where available, `/workspace/p19` contains temporary logs and scripts. Test processes cannot resume mid-case. The local `/workspace/Prompt19-review.zip` opens via index.html after extraction.
- The stored screenshot comparison is still blocked. A second reviewer must approve reference changes following docs/erp/E2E_EVIDENCE.md §3. No snapshots were replaced. The shell and permission-state differences also occur on the unchanged checkpoint. No release approval or merge is implied.

# Prompt 18 · Finance

The goal is to complete the existing light UI across the 47 finance routes on a dedicated branch from the merge of PR #168. Preserve accounting behavior, role restrictions, public routes, named fields and accessibility identifiers. See the Prompt 18 section of [NOTES-ui.md](NOTES-ui.md) for implementation choices, checks and carry-over. Earlier handoff entries below this section record the pre-merge history.

## Current Prompt 18 checkpoint · 16 December 2026

**Open.** Start with the [finance verification report](docs/erp/COMPLETION/UI-LIGHT-18.md) and [UI notes](NOTES-ui.md). The earlier verification checkpoint below remains for history.

- Continue on `resume/finance-18-20261216-1524`. The latest code commit is `d5c90e371961f06298a537f2002bb083ff43e05d`. Its parent `9b2bf85d18da4f4bbc7759d57f2df3a7cd6f74e8` corrected the month-end report rotation, Daily Attendance filter, smoke verdict and throttled company setup tests. The working branch still descends from `e075bf443c653e72093b31a526825aafc7f41645`. Application code, schema, permissions and stored images remain unchanged in this follow-up.
- In `e2e/field.spec.js` at `d5c90e371961f06298a537f2002bb083ff43e05d`, the photo test waits for page requests to finish and the input to attach, then confirms the browser went offline before selecting the file. The earlier 30 s mobile timeout while setting the file reproduced locally in a mixed run. An instrumented repeat passed. The new readiness checks preserve the timeout, offline error, retry, result and late-response assertions. Confirm the timing fix on hosted runners.
- The production build, installable app check, 226.8 KB gzip initial bundle, secret scan and 26 regression gates passed. All 29 targeted Node checks, 10 desktop business-development tests, three desktop administration tests and 24 mobile finance and Data Health tests passed. The combined mobile rerun passed all three affected cases. All 12 P057 scanner checks passed across the three profiles. These counts overlap. Three corrected Node smoke runs each passed all 16 measurements with zero request errors. The report includes the earlier failures and command scope.
- [Draft PR #169](https://github.com/sahaainfra/ERP_SAP-CLS/pull/169) targets this working branch. Review head `bb631b8ebfbaed2c88566746d6b25140c11e3f84` has 846 unapproved access-screen proposals and 423 synthetic signed-in pairs. All 1,692 hashes match. A fresh comparison against the PR files passed all 72 samples for Chart of Accounts, Trial Balance, Posting Rules and Category Mapping in both projects, three widths and three themes. The official stored comparison on the working branch remains red.
- [PR CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175) failed [dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49859515175/job/153640208300). GitHub reported the feature unavailable and returned HTTP 403 on the comparison API. An administrator needs to check [Dependency graph](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis), allow indexing and rerun the check (D-840). Full working-branch CI remains unverified.

**Next steps**

Fetch the working branch, compare its full tip SHA with the remote and the checkpoint receipt, and verify that the code commit above is an ancestor. Follow the setup below. No local job needs resuming. GitHub Actions run independently. Use `gh run list --workflow ci.yml --branch resume/finance-18-20261216-1524` and match the exact head SHA. Older manual runs on this branch can delay or supersede a pending run. Investigate any failures on the current revision. Use `gh pr checks 169` and review its separate results. The user will arrange a second person to review all images at 100%. Record the reviewer's name, decision and approved commit in the report. Keep baselines separate until approved. Rerun the official visual and regression checks after review. Do not merge into main or start Prompt 19.

## Earlier Prompt 18 verification · 16 December 2026 at 17:18 UTC

**Open. No merge or Prompt 19.** Start with the [verification report](docs/erp/COMPLETION/UI-LIGHT-18.md) and the latest [UI notes](NOTES-ui.md). The earlier pause below is historical.

- The fetched GitHub checkpoint `checkpoint/ui-light-18-20261216-1518` matched `e075bf443c653e72093b31a526825aafc7f41645`. Its descendant `resume/finance-18-20261216-1524` has source and tests through `b78e2ac86dac1c71cd16a3e76e0ddb46ce599177`. Later commits record evidence. Fetch the working branch, compare `git rev-parse HEAD` with `git ls-remote origin refs/heads/resume/finance-18-20261216-1524` and continue from that tip. Never reset to the pre-correction checkpoint.
- Verified account conflict reload and the finance workflow sweep. Corrected the finance master capture timing, isolated nested HSE fixtures, enlarged phone checkbox targets and fixed the authorized cash variance diagnostic. Also corrected the Workers Register assertion, opened secondary actions on phones in five specs and restored 44 px invoice queue targets. The report lists changed files, passing tests, reruns, exceptions and performance data.
- The three local review archives listed in the report replace unavailable older scratch archives. They are separate downloads. Retain them outside this environment. No production data, credentials or unapproved baselines were added. Original Prompt 18 attachment and previous scratch scripts were unavailable here. Use the recorded requirements and include the original brief for any further requirement-by-requirement review.
- Follow “Reproducing the finance checks” below. The restored environment used Node 24, npm 11 and system Chromium with `PW_EXE=/usr/bin/chromium` and `--config=playwright.local.config.js`. For coverage use `COVERAGE_BASE=046fb63c262aeb17c8639f4a5df1086f51cfb480`. Use fresh disposable databases. Start with `npm ci --no-audit --no-fund` and `NODE_ENV=production npm run build`. Test workers cannot resume mid-test. For the hosted result use `gh run list --branch resume/finance-18-20261216-1524 --workflow ci.yml` and confirm the head SHA before reading the job results.

Local verification finished at 17:18 UTC. The final production build, PWA, bundle, secret and 26 regression checks passed. The last finance and Data Health run passed 99/99 across desktop, tablet and mobile. The full Node suite at `647794ac4` before the diagnostic had 2,371 passes, 17 service skips and no failures or cancellations. The skipped cases passed separately against disposable services. The corrected code passed 46 focused coverage tests and 65 additional related tests. No local worker or disposable service remains running.

Prompt 18 is still open. The stored visual comparison fails and tablet references are missing. All 846 SUPADM proposals show access refusals. The 423 signed-in pairs cover actual business screens. Neither set has independent approval. Review the latest hosted run on the working branch and resolve remaining failures. The earlier GitHub run had five failures at this checkpoint. Obtain the required named visual review, record the decision and rerun the official gates. Do not merge or start Prompt 19.

## Paused on 16 December 2026 at 15:18 UTC

The user requested a checkpoint and a halt. Work is unfinished. Do not merge or proceed to Prompt 19. The checkpoint branch is `checkpoint/ui-light-18-20261216-1518`. On resumption, fetch that ref, compare its SHA with the verified ID in the checkpoint message and create a new branch there. Do not reset the earlier branches.

The base was main at `046fb63c262aeb17c8639f4a5df1086f51cfb480`. The finance branch `ui-light-18-finance-046fb63c2` has implementation `5b7911a359735ffd5f99b7372068352cabc0d649` and generated audit refresh `fa0c7035bd97779f53834b54af8815db304518e7`. This checkpoint adds the unfinished fetch guard in `src/client/modules/fin/AccountPage.jsx`, this handoff, NOTES-ui.md and two evidence inventories. Review the full change with `git diff --stat 046fb63c2 HEAD`.

### Completed work and decisions

- The user authorized finance on a separate branch after PR #168 merged. Its independent reference approval and CI caveats remain unresolved. Preserve those review requirements.
- Reviewed 47 finance routes. Updated the finance client, styles and en/hi/te catalogues. Shared table controls now cover 26 complete collections. Editable rows, running balances and server-paged results keep their ordering. Preserve amount formatting, separate debit/credit columns, filters and original report totals. The work includes responsive forms, tabs, truncation, state recovery and focus fixes. No changes to APIs, permissions, posting logic, validation, server, database, dependencies or approved screenshots.
- Refreshed the generated UI audit. The classifier sees form controls and cannot detect a table inside the new component, so trial balance and reconciliation are listed as forms. Both remain reports in the UI.
- The 47 done marks in the ignored coverage report record route inspection. They do not mean all release checks passed. The 34 distinct specs include 28 workflow files and six wider checks.

### Verification at the pause

- Before the last account guard, lint, type checking, production build, bundle budget, i18n checks and secret scan passed. The stale UI audit was regenerated with its original screenshot links and passed verification. Fresh i18n tests passed 4/4 and the coverage gate passed on all 12 changed locale files. The isolated production build with the guard passed, with a 226.8 KB gzip initial download and a 171.7 KB largest script. Recheck lint and types on the checkpoint.
- Workflow runs passed 65/67 desktop, 65/67 tablet and 67/67 mobile. Desktop e-way vehicle cancellation and tablet depreciation cancellation passed after focus fixes. The optional finance master screenshot test still timed out on desktop and tablet at network idle. Instrumentation showed a pending telemetry request. A separate copy using trackPageRequests and font readiness passed all seven screens per device. Do not count that as the original spec passing.
- A separate three-device journal test posted a balanced voucher, checked search, report totals and ledger navigation. Debit and credit remained ₹25,000.75. Desktop and tablet sorting passed. A further phone check verified field clearance. Desktop pages.spec.js passed both checks including its three-width sweep. The rest of the sweeps are incomplete.
- Local Node run on an earlier disposable copy ended with 554 passed, two BI volume timing failures (27.04 and 27.06) and 307 cancelled. All four GitHub unit shards passed at 5b7911a35. Rerun the two BI tests under quiet conditions. Never interpret the cancelled tests as passing.
- Inspected 141 before and 141 after views and refreshed the post-change captures. In the final pairs, 120 hashes differed and 21 matched. The [layout CSV](docs/erp/COMPLETION/UI-LIGHT-18-layout.csv) records 282 checks across 47 routes, three languages and two widths. No horizontal overflow or page error was detected. Telugu still uses English fallback for some body copy. These probes do not cover every dialog or every permission.
- The official visual comparison failed at the first chart image in all three desktop themes. The original shell differs and the standard SUPADM test identity lacks access to the chart. Tablet had no stored finance references. Mobile skips by design. An isolated proposal run saved 423 desktop and 274 tablet images. The [inventory](docs/erp/COMPLETION/UI-LIGHT-18-images.csv) lists hashes and 149 missing tablet captures. All 697 are unapproved. No existing references were changed. Follow docs/erp/E2E_EVIDENCE.md §3 for independent review.
- See NOTES-ui.md for cold Fast 3G timings. The after run was heavily CPU contended. Repeat it before drawing a performance conclusion.

### Jobs and remaining work

All local workers were stopped at the pause. They cannot resume mid-test. Restart the manual screen sweep, UI v3 and accessibility sweeps, tablet and mobile checks, full mobile registry crawl and partial tablet visual run on fresh disposable databases. Tablet light finished. Dark was interrupted and high contrast did not run. Local scripts and logs under `/tmp/fin18` and memory-backed copies are ephemeral. The checkout was sparse for disk space, excluding historical media and non-finance baselines. Prefer a fresh full checkout with ample free disk. Only about 180 MB was free at handoff. Local database backups were left intact. No production credentials are needed for these checks.

GitHub Actions was left running independently. [Run 49819372542](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49819372542) on 5b7911a35 showed 15 successful jobs, six running, one skipped and four failures at 15:18 UTC. Failures included perf-smoke, combined regression and E2E shards 4 and 7. The latter include non-finance cases and a tablet P639 missing approval notice. Downloads of the hosted performance and regression artifacts returned Forbidden, so the exact hosted regression cause is unconfirmed. [Run 49827648962](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49827648962) for fa0c7035b was pending. Neither run covers the final guard. Inspect their final status with `gh run view RUN_ID -R sahaainfra/ERP_SAP-CLS`. No checkpoint CI is claimed.

**First task after resumption** is to test the two submit buttons disabled by `q.isFetching` during conflict reload. This targets a possible stale-version race after selecting Reload in P639. The delayed-response probe passed desktop, was interrupted before reaching the tablet assertion, and did not run on mobile. Rerun the unchanged P639 on every project and verify that both forms retain typed input. The supplemental test temporarily holds the GET of the current account after a 409, checks that acc-f-save is disabled, releases the GET and verifies it is enabled before submitting. Then finish the outstanding checks and obtain independent review. Do not treat this checkpoint as release approval.

### Evidence outside Git

The retained workspace archives are `/workspace/Prompt18-finance-review.zip` (paired screens and posted examples) and `/workspace/Prompt18-checkpoint-evidence.zip` (697 proposals, both inventories, route list, coverage report, performance samples and supplemental probe sources). Separate copies of the coverage and layout files are also under /workspace. Download the archives from the checkpoint message before discarding the environment. No test database, environment file, generated build, local credential or unapproved PNG was committed. The local pre-guard dist folder is stale. Rebuild before use.

## Reproducing the finance checks

Use Node 24, npm 11, the checked-in lockfile and Chrome or Chromium. Run `npm ci --no-audit --no-fund` for a fresh checkout. Run `npm run dev` for the development API and Vite client. Build with `NODE_ENV=production npm run build` before running Playwright. Use disposable test databases only. The test launchers recreate their SQLite files. Local finance checks used synthetic data and development headers, with no production credentials.

Run `npm run lint`, `npm run typecheck`, `ERP_TEST_TIME_FACTOR=3 npm test`, `npm run erp:bundle-budget` and `npm run erp:secret-scan`. Use `node scripts/i18n_coverage.mjs --check` and `node scripts/i18n_hardcoded.mjs --check`. From the generated `reports/ui-coverage.md`, select module fin and prompt 18. Put the 47 route paths one per line in a temporary file. Use the union of the specs column for the three test projects, with a fresh database per project to avoid collisions. Limit the sweeps with `PAGES_ROUTES_FILE`, `VISUAL_ROUTES_FILE`, `MAN_ROUTES` and `A11Y_ROUTES`. Set `UI_SHOTS_ROUTES` to the same list and use `UI_SHOTS_TAG=18-after npm run ui:shots`. For the pre-change comparison, use the base commit and the tag `18-before`. Keep screenshots in separate review output until approved.

---

# Prompt 17 · CI follow-up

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

# Prompt 17 checkpoint · 16 December 2026 · 08:54 UTC

**Local verification finished. Hosted checks and independent review remain open.** The branch `checkpoint/ui-light-17-20261216-0855` preserves the verified PR revision described below plus this handoff and NOTES-ui.md update. No merge to main. Prompt 18 has not started.

**PR #168 remains blocked.** At 08:55 UTC the full PR rollup had 15 successful checks, two failures and ten jobs in progress. The CI workflow's CodeQL execution passed, but the [separate CodeQL results check](https://github.com/sahaainfra/ERP_SAP-CLS/runs/153280263105) failed with three high-severity annotations. Dependency review is the other failure. No independent review was recorded.

Compared the exact annotated source lines at PR head `b14c9a60c2f1b9748eb5f71af2f2826f98135fc7` to main `36aba2fc20739cf9463409962118a8a307de8dbc`. All three lines also occur verbatim on main. That does not establish whether surrounding changes introduced a new data flow or whether an alert is safe to dismiss.

| File | PR line | Main line | Reported issue |
|---|---:|---:|---|
| src/client/modules/core/pages/SecuritySettingsPage.jsx | 119 | 115 | Only the first role separator is replaced |
| src/client/modules/core/pages/ui.jsx | 183 | 183 | DOM text reinterpreted as HTML at the shared link |
| tests/messaging-features.test.js | 317 | 314 | SHA-1 HMAC in the TURN protocol assertion |

Next, obtain the full alert paths from a maintainer with code-scanning access. This integration received HTTP 403 on the alert listing. Review each flow, resolve confirmed issues and repeat the affected tests and GitHub checks. Do not suppress alerts, weaken the protocol assertion or change security contracts to clear the gate. No product or test changes were made after these alerts appeared. The remaining time in the prompt would not cover another full local verification cycle.

## CI workflow and pending review

[PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) is open at `b14c9a60c2f1b9748eb5f71af2f2826f98135fc7` on `resume/ui-light-17-dac34c74`. The remote head was verified after a fast-forward push. At 08:54 UTC on 16 December 2026, [full CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49754810615) showed 15 passes, one failure and 10 jobs in progress. The four unit shards, client build, CodeQL, security, container scan, DAST, deployment rehearsal, PostgreSQL, object storage and ClamAV, integration threads and performance smoke passed. The combined unit, API and static checks passed as well. Both fixed-date suites and all eight browser shards were running. GitHub runs them independently. The final verify result was still pending.

[Dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49754810615/job/153274873440) reported unsupported repository configuration. The comparison endpoint returned HTTP 403. The current log download was denied at productionresultssa11.blob.core.windows.net even after retrying outside the command sandbox. The job annotation was readable. GitHub listed only the PR author as collaborator and zero reviews. A second person must review the proposed images. No review or dependency exception has been applied.

## Next action

Verify this checkpoint against the SHA supplied in the checkpoint report. Create a new working branch from it. Check `gh run view 49754810615` and `gh pr checks 168` first. Use the latest head for any diagnosis. Follow the setup and remaining gates below. No local test process remains running or needs resuming. The generated ZIP viewers, validation data and local coverage report are workspace artifacts. The repository contains the 792 proposals, hashes, route coverage and per-case outcomes. Keep the checkpoint unchanged.

---

# Prompt 17 · Integrated verification · 16 December 2026

**Prompt 17 is open. Do not merge or start Prompt 18.** This section supersedes the earlier pauses. The goal remains the approved light UI on all 44 company setup, messaging and policy routes. Work started from a clean fetch of `checkpoint/ui-light-17-20261216-0241` at `dac34c74b0934e12bb6e89450200922eef39cd5e` on a new working branch. GitHub also contained the later descendant `checkpoint/ui-light-17-20261216-0550` at `d0e70be695726d5bdea657be47fe9b27ccba0dc5`, including the 05:33 handoff and [PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168). Integration commit `879a91d23c3d2302a8214251d3d4c2e9b87b9b94` preserves both histories. The test fixture corrections are at `799272ebb04dd3033fb29e3336433198c7d199ba`. The original checkpoint branches and main were left intact.

## What changed since 05:50

- `FlagsPage.jsx`, `SchedulesPage.jsx` and the English, Hindi and Telugu core catalogues localize three scope labels and the schedule request. CSV export values remain unchanged. Retained the later checkpoint's phone field sizing, Connectors toolbar stability, content visibility for the two large pages, Data Health notice targeting and segmented Architecture captures.
- `e2e/files.spec.js` checks the matching approval response before checking the confirmation and changed limits. `e2e/pages.spec.js` waits for progressive rendering in the guide before taking layout and accessibility measurements. Kept the existing assertions, time limits, 1% visual tolerance, masks and all PNGs.
- `tests/helpers/message_clock.mjs`, `tests/messages-scope.test.js` and `tests/messaging-features.test.js` align SQLite's two-argument strftime with the simulated JavaScript clock on three in-memory fixtures only. Real dates for joins and call starts conflicted with simulated dates for departures, messages and expiry. In November a valid post-rejoin message was hidden. In March search showed a message sent while absent and a new call was immediately missed. All original visibility, access and call assertions remain. No edits to server code, schema, migrations, API contracts, permission rules, dependency manifests or workflows.
- `src/client/modules/core/pages/setup.css` at `a09a31fa7dd482f29359fe34fba397dfdfc3bac3` keeps the File Storage submit button text and background in sync during a retry while retaining the press animation.
- Evidence is in [the visual record](docs/erp/COMPLETION/UI-LIGHT-17.md), [test mapping](docs/erp/COMPLETION/UI-LIGHT-17-shard-coverage.csv) and [NOTES-ui.md](NOTES-ui.md). The earlier handoffs below retain the prior failures, retries and decision history.

## Local results and remaining gates

- Final isolated `npm test` at `a09a31fa7` completed in 31 min 11 s with 2,369 passes, 17 service skips and zero failures or cancellations. The earlier integrated run had one timing failure at 786 ms against 500 ms for a 100,000-alert query. All four tests in that file and then the full suite passed without other workloads. The 17 service cases passed separately on the supplied checkout with synthetic PostgreSQL, MinIO and ClamAV services. The available MinIO build differs from CI. See the latest notes for versions and limits.
- The 25 regression stages passed, including lint and typecheck. Final production build and bundle budget passed at 226.2 KB gzip. Targeted i18n LCOV passed the changed-file gate on all 13 eligible files. Both 84-test fixed-date groups passed. The two messaging files passed all nine cases on each simulated date and the normal clock. Full hosted date suites remain separate.
- Across 46 mapped Playwright specs, 483 project cases passed and 30 skipped by design. All 792 visual comparisons passed. The last CSS correction was rechecked with the full phone flow, three-profile File Storage cases, all 18 relevant visual comparisons and byte-identical unmasked captures. All 264 layout probes passed. The 44-route mobile axe sweep found zero violations. See the final Prompt 17 section in NOTES-ui.md for performance numbers, earlier failures and the limits of these checks. Cold load still shows about two seconds before the first skeleton and Architecture has long tasks.
- [Full CI on the prior PR head](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49729620026) finished with 15 passes, 8 failures, 4 cancellations and 2 skips. Hosted diagnostics remain restricted because this environment denies the Azure log download destination, including productionresultssa30.blob.core.windows.net. No service credentials were needed from the owner for the local work.
- All local test jobs finished. Start new runs from the beginning if needed. GitHub Actions continue independently. Check `gh pr checks 168` and `gh pr view 168 --json headRefOid,reviews` after the update. Obtain failed logs without sharing signed links or credentials, check dependency graph support with a repository administrator, and arrange independent per-image review. Record the approval URL, reviewer and reviewed SHA. Keep main unchanged and Prompt 18 on hold until the checks and approval are complete.

## Reproduction

Use Node 24, npm 11 and Chromium. Run `npm ci --no-audit --no-fund`, then `npm run dev` for API 3000 and Vite 5173. For a production client run `NODE_ENV=production npm run build`, `npm run erp:bundle-budget` and `npm start`. The verified environment used Node 24.22.3, npm 11.19.1 and /usr/bin/chromium. Use disposable SQLite fixtures in isolated worktrees. Do not copy live credentials or production data.

Run `ERP_TEST_TIME_FACTOR=3 npm test` in a clean tree without a built dist, then `npm run erp:regression -- --skip-e2e --skip unit-api,coverage-gate` for the separately measured gates. Run the [clock commands](#restart-instructions) below with `tests/messaging-features.test.js` as well. The full CI clock job uses all tests. Avoid concurrent jobs during timing assertions.

Use the [browser setup](#setup-and-next-steps) below. Supply the routes from the image inventory, one unique path per line, to PAGES_ROUTES_FILE, VISUAL_ROUTES_FILE, A11Y_ROUTES and MAN_ROUTES. For unmasked captures set UI_SHOTS_ROUTES to that list and UI_SHOTS_TAG to a fresh name. The 46 mapped specs include 41 functional files, pages, the three tst sweeps and a0-visual. Use SHOTS=1, PW_EXE=/usr/bin/chromium and `--update-snapshots=none` for comparisons. Run one project at a time or isolate each database and port.

---

# Prompt 17 paused by request · 16 December 2026 · 05:50 UTC

**Stop here. No merge. Prompt 18 remains on hold.** The goal is to finish and verify the approved light UI for all 44 company setup, messaging and policy routes while preserving the API, database and business rules. This checkpoint on `checkpoint/ui-light-17-20261216-0550` descends from `be66583b450e565c91b96b8603ecb176db5391f7`. It preserves the completed implementation, 792 unchanged proposals, review inventory and earlier results. Verify the new branch against the SHA in the checkpoint report before creating a fresh working branch. The earlier checkpoint and [main](https://github.com/sahaainfra/ERP_SAP-CLS/tree/main) were left intact.

## Changes and results since the preceding checkpoint

- No application or test code changed. This commit records the pause in HANDOFF.md and retains the [partial browser test mapping](docs/erp/COMPLETION/UI-LIGHT-17-shard-coverage.csv). The prior section below contains measurements, setup and the original verification history. The latest information here supersedes its PR status.
- [PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) is ready for review at `73479349e4b6eea5edafacc821306989676f2062` on `resume/ui-light-17-dac34c74`. Its description retains all 792 image names and links the evidence. There were zero reviews. No independent approval has been recorded.
- [Quick CI](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49726134752) finished with 11 passes, nine skips and one failure. GitHub reports that dependency review is unsupported. The dependency comparison API returned HTTP 403. The dependency manifests, lockfiles, workflow definitions, server, migrations and Node tests are unchanged against main at `36aba2fc20739cf9463409962118a8a307de8dbc`. This comparison cannot replace the required check.
- The focused clock, date, translation, UI, architecture and CI gate tests passed 37 of 37 on each CI date. The next local module run was deliberately interrupted at the pause. The 2026-11-15 process reported 13 passes, zero failures and six cancellations, exit 143. The 2027-03-31 module run never started. No complete fixed-date pass is established.
- Playwright discovery only mapped 114 changed-spec cases across shards 1, 4, 6 and 7. Of those, 112 matched prior local passes. Two mobile cases share line 79 in `p011-numbering.spec.js` and remain ambiguous in the CSV. Its local run column uses the same labels as the validation package. Compare the full test titles next time. These are local matches across multiple runs, not GitHub verdicts. The updated Data Health spec appears on shards 1, 4 and 7. No cause of the CI failures is confirmed.

## Job state and blockers at the pause

- The PR's `full-ci` label started [full CI on the current head](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49729620026). At the last observation 15 jobs were running and ten queued. The [older full run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49719472827) at `497fbb348` had 14 passes, one skip, five running and six failures in smoke, both date jobs and E2E shards 1, 4 and 7. Both runs continue on GitHub independently. Check their final status before rerunning anything.
- No local task remains running from this verification. Local tests must restart from the beginning. Four detached, idle test servers from Prompts 14 and 15 on ports 3415, 3426, 3503 and 3504 were stopped to prevent further automatic snapshots. Their data and backups were retained. Only about 260 MB was free. Restore disk capacity before large runs. The saved review archive was checked byte for byte before clearing duplicate temporary PNGs. Browser compilation cache created during discovery was cleared.
- The Cloud network policy blocks GitHub Actions downloads from `productionresultssa13.blob.core.windows.net`, including outside the command sandbox. Enable that host in the running environment or supply the failed job logs and artifacts. Never commit signed URLs, private data or credentials. No production credentials were required for local verification.

## Restart instructions

Use Node 24, npm 11 and Chromium. After checking available disk, run `npm ci --no-audit --no-fund` and `npm run dev` for the API on 3000 and Vite on 5173. For the production build use `NODE_ENV=production npm run build` then `npm start`. Use isolated synthetic SQLite test fixtures. See [Setup and next steps](#setup-and-next-steps) below for the browser runs. To resume the interrupted local diagnostics from the repository root, run these groups separately with Bash.

```bash
for day in 2026-11-15 2027-03-31; do
  (
    export TZ=Asia/Kolkata ERP_TEST_NOW="${day}T06:00:00Z" ERP_TEST_TIME_FACTOR=3
    export NODE_OPTIONS=--import=./tests/helpers/test_clock.mjs
    node --test --test-reporter=spec --test-concurrency=1 tests/{clock,dates-format,i18n-lint,i18n-words,ui-breakpoints,ui-v3,architecture,ci-gate}.test.js
    node --test --test-reporter=spec --test-concurrency=1 tests/{admin-connectors,connectors-api,i18n-api,messages-scope,messages,policies,ui-api}.test.js
  )
done
```

**Next step when authorized to resume** — Read the two full GitHub runs and restore log access. Have a repository administrator verify [Dependency graph and eligibility](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Reproduce remaining failures, finish the interrupted tests and obtain an independent GitHub review of the three themes at 100% under [E2E evidence §3](docs/erp/E2E_EVIDENCE.md). Record the reviewer, URL and reviewed commit in [the visual record](docs/erp/COMPLETION/UI-LIGHT-17.md). Keep the checks and approval requirement intact. No authorization to merge while paused.

---

# Prompt 17 checkpoint · 16 December 2026 · 05:40 UTC

**Paused before the time limit. Prompt 17 remains open. Do not merge or begin Prompt 18.** The new branch is `checkpoint/ui-light-17-20261216-0533`. Its parent `73479349e4b6eea5edafacc821306989676f2062` is the code and test revision on `resume/ui-light-17-dac34c74` in [draft PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168). This checkpoint adds the handoff, notes and route record. The earlier checkpoint and main remain unchanged. Use the commit ID in the checkpoint report to verify the remote branch before creating another working branch.

Both GitHub and `FETCH_HEAD` matched `dac34c74b0934e12bb6e89450200922eef39cd5e` on `checkpoint/ui-light-17-20261216-0241`. The checkpoint is unchanged. Target `main` was `36aba2fc20739cf9463409962118a8a307de8dbc`. **Keep Prompt 18 on hold.** Merge requires passing checks and independent GitHub approval for the [792 proposed images](docs/erp/COMPLETION/UI-LIGHT-17-images.csv). Record the approved commit and reviewer in [the review record](docs/erp/COMPLETION/UI-LIGHT-17.md). The Prompt 16 exceptions do not extend to this change.

The goal is to complete and validate the 44 setup, messaging and policy routes. The previous implementation and image proposal remain intact. This pass adds phone field sizing, deferred offscreen layout and translations for feedback on core pages. See [NOTES-ui.md](NOTES-ui.md) for the files, measurements and limitations. There are no changes to server code, data structures, API calls, approval rules, permissions or validation conditions.

## Environment and evidence

Node 24.22.3, npm 11.19.1, Chromium and synthetic SQLite companies are sufficient. A clean `npm ci --no-audit --no-fund` installed 329 packages. No production credentials or database are needed. The prior machine's paused evidence ZIP and scratch logs were unavailable. The Git history, proposal images, hashes, review CSV and previous verification notes were recovered. Keep local logs, snapshots of databases, credentials and browser output out of Git. Recreate runs from the commands below if the machine changes.

## Local verification

- Lint, typecheck, production build, secret scan, UI audit, both i18n gates, 5,333-route check and bundle budget passed. The initial bundle measured 226.2 KB gzip against 350 KB. The 186 new translations rendered with their expected substitutions. All 264 layout cases passed after retrying one timed-out case. The 360 px scan found no axe violations, page overflow or undersized text inputs. The 39 native control size warnings had linked labels of at least 44 × 44 px. The mobile crawl passed all 755 routes in 29.2 minutes.
- Verified all 792 proposal hashes and both projects passed all 396 comparisons each, with the existing masks and 1% tolerance. Reviewed 132 unmasked before/after pairs as contact sheets. All 44 rows are checked in the local coverage report and tracked in the [route record](docs/erp/COMPLETION/UI-LIGHT-17.md). The PR lists 792 images and has no independent approval.
- Final desktop functional rerun passed 162 with one skip. Tablet passed 161 with one skip and phone passed 144 with 18 skips. Tablet and phone each had one Route Registry timeout that passed separately under lighter load. The phone needed two retries. After targeting the Data Health result notice, its 12 cases also passed separately on all three profiles. The earlier Licence Register connection reset did not recur. See NOTES-ui.md for run ordering and limits.
- Fast 3G median readiness fell from 6.732 to 5.208 seconds on Architecture and from 3.778 to 3.670 on Scheduled Jobs. Long tasks remain. Local API load smoke missed p95 navigation and punch-in targets.

## GitHub gates at 05:40 UTC

- [PR checks at `73479349e`](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49726134752) · 9 passed, 1 failed, 7 skipped, 1 running. GitHub reports that dependency review is unsupported. The two earlier PR runs [49710527923](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49710527923) and [49719440785](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49719440785) each passed 11 jobs, including verify, with the same failed dependency check and nine skips.
- [Full CI at `497fbb348`](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49719472827) · 14 passed, 6 failed, 1 skipped, 5 running. This run includes the final application source and predates the Data Health locator fix. All four normal unit shards and the aggregate unit/API/static job passed. Performance smoke, the 2026-11-15 and 2027-03-31 unit runs and E2E shards 1, 4 and 7 failed. The original [checkpoint](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49705973054) and [main](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49693745327) each had 14 passes, eight failures including verify, four cancellations and three skips. Both failed the two fixed dates, smoke and shards 1, 4, 6 and 7. Log and artifact downloads returned HTTP 403. Similar outcomes alone do not establish the same root cause.

## Resume here

1. Inspect the linked runs again. Any active GitHub jobs can finish independently. Obtain access to the failed job logs and artifacts, compare failures on main and the PR, and reproduce them on isolated fixtures. The repository administrator needs to check [Dependency graph and eligibility](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis). Keep required checks enabled.
2. Follow the [setup commands in HANDOFF.md](HANDOFF.md#setup-and-next-steps) in a clean worktree. Repeat the UI suites after changes and run full CI on the final head, including fixed dates and load smoke. Do not change server logic, budgets or visual masks to obtain a pass.
3. Have a second person review all 792 proposals at 100% and approve the reviewed commit on GitHub. Record the review URL, reviewer and commit in the review record. Only merge when the required checks and independent approval are in place. Keep Prompt 18 on hold.

No local verification job from this pass remains active. Browser and unit runs must restart after a reset. For setup, use the commands under **Setup and next steps** in the historical section below. The new machine-local evidence files are `/workspace/Prompt17-visual-review.zip`, `/workspace/Prompt17-route-comparisons.zip`, `/workspace/Prompt17-validation.zip` and `/workspace/ui-coverage-17.md`. Extract either viewer and open `index.html`. The validation package records per-case outcomes and timings. Save copies before replacing this machine. Local evidence, credentials, dependencies and databases are excluded from Git.

Disk space was low. Recheck free space before new builds. Existing background servers were left alone. In the temporary Prompt 16 worktrees `/tmp/erp16-{before,node,crawl}`, bulky tracked evidence was omitted using sparse checkout and remains in Git. The ignored deployment fixtures in `/tmp/erp16-node`, `/tmp/merge-ops.GPqFH4` and `/tmp/h14-ops.4vKHL4` were archived and compared before removing the redundant extracted copies. Each has its own `.deploy-fixtures-17.tar.gz`. Extract only in a fresh directory if needed.

---

# Historical pause of Prompt 17 · 16 December 2026 UTC

Resume from the tip of `checkpoint/ui-light-17-20261216-0241` in [ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). Verify its SHA against the checkpoint report, then branch from it. Do not change the original checkpoints or merge this work. Prompt 18 remains on hold.

## Goal and implementation

Apply the approved light UI to all 44 company setup, messaging and policy routes from Prompt 17. Keep the database, API contracts, validation, permissions, workflow and business rules intact. The user supplied the Prompt 17 brief again. [PR #167](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167) merged Prompt 16 at `36aba2fc20739cf9463409962118a8a307de8dbc` with exceptions for dependency review and independent approval for that PR only. Its [main CI run](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49693745327) had failures in performance, date-specific unit jobs and E2E shards. Check its current status separately.

The resume branch retained the prior work from `0125bb8cf` and `bb18cb721` and integrated main before continuing. Its last pushed commit was `b95aa741a679037a32f4b9991b8082501b387e1b`. The new checkpoint includes all of that work and the separate PNG proposal `f9d939a10a127a242dcd43f83bea52c85a9dab07`.

- Fixed the Holidays descriptor scope. Updated shared page headers, feedback states, tables, phone cards, form section links, action bars and multilingual labels. Use local controls only for complete collections. Retain server order for paged or ranked results, including the top ten event types.
- Preserved the existing message flows. Desktop and tablet show two panes. Phone shows a single pane with Back. Details sit below the desktop thread or overlay smaller screens. Policy text uses a readable line length. The long Architecture guide renders progressively at section boundaries outside code fences.
- Replaced nonexistent test companies with isolated fixtures. Phone tests open the secondary action menu. Initial requests settle before offline messaging tests disconnect. The long conversation checks scroll and keyboard paging. Diagnostic export compares the download with the actual response for that trace, avoiding differences from newly appended spans.
- See [NOTES-ui.md](NOTES-ui.md) for the change history and [the image inventory](docs/erp/COMPLETION/UI-LIGHT-17-images.csv) for 396 changed desktop and 396 new tablet proposals, their hashes and review focus. These references await review.

## Verification at the pause

Passed lint, type checking, build, bundle budget (226.2 KB gzip of 350 KB), secret scan, translation checks, UI audit, 25 separate regression stages and 28 focused Node tests. Full Node and browser runs were separate. No full LCOV report or changed-file coverage gate was run. All 44 routes opened. Reviewed 132 before and 132 after images as contact sheets. The 755-route phone crawl, scoped page checks, optional screenshot cases, manual capture and accessibility sweep ran. All 264 combinations of route, width and language passed the layout probe. See NOTES-ui.md for raw accessibility advisories and provisional timing results.

**Stopped all three local development jobs at the user's request.** None can resume mid-run. Restart in fresh test environments. No development server or watcher from these jobs was left running. GitHub Actions run independently.

- Full `npm test` in an isolated earlier UI checkout reported 1,665 passes, 0 failures, 8 skips and 125 cancellations after interruption. This is an incomplete run. Rerun on the checkpoint source.
- Initial combined runs had 10 desktop, 2 tablet and 15 mobile failures. Test fixes and focused reruns covered fixture contamination, menu access, approval identity, offline timing and export. One transient file-storage contrast finding passed five repeats. The latest combined desktop run stopped with 141 passes, one earlier trace comparison failure, one interrupted policy case and 20 unrun cases. The revised trace test passed twice on each profile separately. The queued tablet and phone repeats never started.
- Official desktop light and dark visual comparisons passed against the proposal. High contrast was interrupted. Tablet comparison was queued. The visual spec covers 360, 768 and 1280 px itself and skips the mobile project. Keep the existing masks and 1% tolerance. A second person must approve the images under docs/erp/E2E_EVIDENCE.md §3. No such approval has been recorded.

## Setup and next steps

First rerun the incomplete suites on a fresh work branch. Use Node 24, npm 11 and Chromium on Linux. Run `npm ci --no-audit --no-fund`. For development run `npm run dev` (API 3000, Vite 5173). For production-like testing use `NODE_ENV=production npm run build` then `npm start`. Local checks use disposable SQLite and synthetic identities. Production credentials and database files are unnecessary.

Use a clean checkout without dist for the full Node suite. For Playwright build the client first and use the local Playwright config. Use separate fresh runs for each project and for the visual spec, which reserves company codes. The commands below assume the repository root and system Chromium.

```bash
ERP_TEST_TIME_FACTOR=3 npm test
npm run lint
npm run typecheck
NODE_ENV=production npm run build
npm run erp:bundle-budget
npm run erp:secret-scan
test -f reports/ui-coverage.md || npm run ui:coverage
awk -F' *[|] *' '$4=="17" {print $3}' reports/ui-coverage.md > /tmp/ui17.routes
awk -F' *[|] *' '$4=="17" {print $5}' reports/ui-coverage.md | tr ',' '\n' | sed 's/^ *//;s/ *$//' | sort -u > /tmp/ui17.specs
wc -l /tmp/ui17.routes /tmp/ui17.specs
export PW_EXE=/usr/bin/chromium
export PAGES_ROUTES_FILE=/tmp/ui17.routes VISUAL_ROUTES_FILE=/tmp/ui17.routes
export A11Y_ROUTES=/tmp/ui17.routes MAN_ROUTES=/tmp/ui17.routes
for project in desktop tablet mobile; do
  SHOTS=1 npm run test:e2e -- --config=playwright.local.config.js --project="$project" --update-snapshots=none $(grep -v 'a0-visual.spec.js' /tmp/ui17.specs)
  npm run test:e2e -- --config=playwright.local.config.js --project="$project" --update-snapshots=none e2e/a0-visual.spec.js
done
```

Check for 44 routes and 46 specs. Review failures and accessibility advisories, repeat Fast 3G measurements under lower load and finalize the coverage matrix only after verification. Prepare the per-image review using the tracked CSV. Record the approved commit and reviewer in the completion report before merging. Do not start Prompt 18 until Prompt 17 is complete.

Raw before/after captures, probe scripts and metrics were preserved locally in `/workspace/Prompt17-paused-evidence.zip`. Logs in `/tmp/check17` and test worktrees are machine-local and may disappear on replacement. The archive and ignored reports, databases, environment settings and credentials are excluded from Git. The route table below tracks evidence available at pause, not final sign-off.

| Module | Route | Captures reviewed | Language and width checks | Mapped specs |
|---|---|---|---|---|
| core | `/admin/feature-flags` | 3 pairs | 6/6 | 10 |
| core | `/admin/audit` | 3 pairs | 6/6 | 7 |
| core | `/admin/security-events` | 3 pairs | 6/6 | 7 |
| core | `/admin/security/routes` | 3 pairs | 6/6 | 8 |
| core | `/admin/security/settings` | 3 pairs | 6/6 | 8 |
| core | `/admin/about` | 3 pairs | 6/6 | 17 |
| core | `/admin/data-health` | 3 pairs | 6/6 | 7 |
| core | `/admin/architecture` | 3 pairs | 6/6 | 7 |
| core | `/admin/company-settings` | 3 pairs | 6/6 | 7 |
| core | `/admin/financial-years` | 3 pairs | 6/6 | 7 |
| core | `/admin/numbering` | 3 pairs | 6/6 | 8 |
| core | `/admin/parameters` | 3 pairs | 6/6 | 7 |
| core | `/admin/holidays` | 3 pairs | 6/6 | 8 |
| core | `/admin/operations` | 3 pairs | 6/6 | 8 |
| core | `/admin/operations/health` | 3 pairs | 6/6 | 7 |
| core | `/admin/integrations` | 3 pairs | 6/6 | 8 |
| core | `/admin/integrations/connector` | 3 pairs | 6/6 | 7 |
| core | `/admin/integrations/log` | 3 pairs | 6/6 | 7 |
| core | `/admin/operations/dead-letters` | 3 pairs | 6/6 | 7 |
| core | `/admin/operations/jobs` | 3 pairs | 6/6 | 6 |
| core | `/admin/operations/schedules` | 3 pairs | 6/6 | 7 |
| core | `/admin/file-storage` | 3 pairs | 6/6 | 8 |
| core | `/admin/sample-documents` | 3 pairs | 6/6 | 8 |
| core | `/admin/formulas` | 3 pairs | 6/6 | 8 |
| core | `/admin/formulas/shadow` | 3 pairs | 6/6 | 7 |
| core | `/admin/sample-bills` | 3 pairs | 6/6 | 9 |
| core | `/admin/approvals` | 3 pairs | 6/6 | 9 |
| msg | `/collab/messages` | 3 pairs | 6/6 | 17 |
| msg | `/collab/call` | 3 pairs | 6/6 | 8 |
| msg | `/admin/messaging` | 3 pairs | 6/6 | 9 |
| msg | `/collab/safety-number` | 3 pairs | 6/6 | 9 |
| msg | `/admin/secure-messaging` | 3 pairs | 6/6 | 9 |
| msg | `/admin/licences` | 3 pairs | 6/6 | 9 |
| msg | `/collab/center` | 3 pairs | 6/6 | 9 |
| msg | `/collab/acknowledgements` | 3 pairs | 6/6 | 8 |
| msg | `/collab/instructions` | 3 pairs | 6/6 | 9 |
| msg | `/collab/announcements` | 3 pairs | 6/6 | 9 |
| msg | `/collab/announcements/new` | 3 pairs | 6/6 | 9 |
| msg | `/admin/auto-groups` | 3 pairs | 6/6 | 9 |
| msg | `/collab/messages/new` | 3 pairs | 6/6 | 9 |
| pol | `/collab/policies` | 3 pairs | 6/6 | 9 |
| pol | `/collab/policies/edit` | 3 pairs | 6/6 | 9 |
| pol | `/collab/my-policies` | 3 pairs | 6/6 | 9 |
| pol | `/admin/policy-drafts` | 3 pairs | 6/6 | 9 |

---

# Earlier handoffs for historical context

# Resume point · Prompt 16 awaiting GitHub approval

**16 December 2026 UTC** · The latest request requires completing and merging Prompt 16 before resuming Prompt 17. Prompt 18 follows full verification of Prompt 17. The handoffs below describe earlier sessions. Use this section for current sequencing.

## Source and environment

- Fetched `checkpoint/ui-light-17-20261216-0052` from [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS) and confirmed its full SHA `0125bb8cf533a7f2be9833cf53b27352f09184ed` twice. Created `resume/ui-light-17-20261216-verified` from that SHA. The 77 source and translation files for the partial Prompt 17 work are preserved. The checkpoint also carried the previous handoff.
- The primary workspace is `/workspace/ERP_SAP-CLS`. Node 24.22.3, npm 11.19.1 and system Chromium were available. Installed 329 packages with `npm ci --cache /tmp/erp-17-npm-cache --no-audit --no-fund` and checked the dependency tree. On fresh machines use the same command with a writable cache. Use `npm run dev` for API and Vite or the commands below for production and verification. The local checks used fresh test databases.
- Only the Prompt 16 brief was found in this workspace. The Prompt 17 and 18 briefs and the newer evidence archives listed in the historical handoff were absent. The ignored coverage file here has 30 Prompt 16, 44 Prompt 17 and 47 Prompt 18 rows, with none of those rows marked. It predates the completed Prompt 16 review work described below. Preserve it before regenerating coverage. Recover the full briefs and the later evidence where available.

## Saved verification milestone

This documentation checkpoint is `checkpoint/ui-light-17-20261216-0124`. All verification processes ended normally. There are no active jobs to resume. The independent PR checkout passed 25 regression stages, three client stages, 163 focused tests and all 522 comparisons with updates disabled. The job summary and local results are in `/workspace/PR167-verification.zip`. Both ZIP files are local deliverables. The original GitHub report and raw log downloads returned HTTP 403. The PR still had zero reviews and a failing dependency check on the last remote query. Prompt 17 implementation and Prompt 18 remain pending.

## PR #167 and the next action

[PR #167](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167) is open from `resume/ui-light-16-verified` at `78adefb8cdaa6113e2b29e4801051b8ef78492bc` against `main` at `fc63c5029a9436b4f652ce004605132cfc11aae3`. Its head is the direct parent of the supplied Prompt 17 checkpoint. Verification used an isolated checkout of the PR head in `/tmp/erp-pr167-0052`. See the December 16 entry in `NOTES-ui.md` for results and limitations.

1. The owner needs to enable Dependency graph under [repository security settings](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and allow indexing. GitHub reports no manifests, the dependency comparison returned HTTP 403 and the settings page could not be opened in the Cloud browser. This is the repository issue tracked as D-840 and D-970. After checking the current head, rerun the failed dependency-review job and verify its result. For the current run use `gh run rerun 49679148009 --failed` if supported, or use the failed job's GitHub Actions page.
2. Obtain a second person's review under `docs/erp/E2E_EVIDENCE.md` §3. The only collaborator and CODEOWNER returned was the PR author. GitHub listed zero requested or suggested reviewers and zero submitted reviews. A design or module owner needs to compare all proposed references at native size, approve the light, dark and high-contrast sets on GitHub and identify the reviewed commit. Record that approval in the part's completion document. The local reviewer archive is `/workspace/PR167-visual-review.zip`. It contains the images and hashes, and can be regenerated from the PR and its base. It is outside Git.
3. Verify the current head, all applicable checks and approval immediately before merging PR #167. Verify the resulting main commit. Then create a working branch from the latest saved checkpoint and integrate the verified main history while preserving the Prompt 17 work. Keep unfinished Prompt 17 changes out of PR #167.
4. The first Prompt 17 fix remains the scope of `calHolidaysFields` in `HolidaysPage.jsx`. Follow the setup, remaining tasks and checks in the historical Prompt 17 section below. Do not start finance until Prompt 17 is complete.

---

# Historical checkpoint · Prompt 17 in progress, Prompt 18 queued

**16 December 2026 UTC** · Development paused at the user's request. This is unfinished work with a known lint failure. No merge, release, baseline acceptance or route completion is implied.

## Source and next action

- Repository [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). Checkpoint branch `checkpoint/ui-light-17-20261216-0052` preserves the uncommitted work from `ui-light-17`, based on `78adefb8cdaa6113e2b29e4801051b8ef78492bc` (Prompt 16). The workspace is `/workspace/ERP_SAP-CLS-p16`. The first parent is the before-build source. Keep this checkpoint intact and create a fresh working branch when the user resumes.
- **First fix on resume** — In `src/client/modules/core/pages/HolidaysPage.jsx`, move `calHolidaysFields` from inside `rowsFromWorkbook` to module scope. ESLint reports unused at line 27 and undefined at line 140. Rendering a calendar with holidays can throw. Check workbook import, a populated calendar, sorting and the delete action. Rerun lint and build before broader verification.
- Prompt 16 remains subject to the user's independent GitHub approval requirement for [PR #167](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167). At the last check, independent review and the dependency review check were outstanding. Recheck GitHub before considering any merge. The current request authorizes checkpointing only. The previous handoff is preserved below as historical context.

## Goal and progress

The user asked to continue the approved light UI across setup, messages and policies (Prompt 17, 44 routes, 46 mapped specs), then finance (Prompt 18, 47 routes, 34 mapped specs). Follow `docs/ui/light-theme-spec.md`, `NOTES-ui.md`, the coverage inventory and the user attachments `17-company-set-up-messages-and-policies.md` and `18-finance.md`. Keep the UI-only scope, shared components, token colours, 600/1200/1600 breakpoints and English, Hindi and Telugu support. Preserve test IDs, accessible names, routes, fields, permissions, APIs, schema, business logic, workflow and posting rules. Each brief allows roughly three hours. Document carry-over in NOTES-ui.md before calling a prompt done.

- Reviewed the existing coverage and initial screenshots. Started from the existing shared page headers and fields. Added `CollectionTable` for 28 tables using shared TableTools, SortableTh and useTableControls. It keeps captions, action cells, row renderers and existing table identifiers. The intent is to apply local operations only to complete datasets. Keep server pagination and capped responses in server order. Recheck endpoint limits before extending this. Ordered calculations and editable grids also require care.
- Added `SectionNav` for long forms, shared action bars, truncation, loading and empty states, module styles and responsive adjustments. Messages now uses a list plus conversation on wide screens, with desktop details inside the conversation and a smaller-screen overlay. Phone retains the existing Back behaviour. Search and Unread already existed. Policy body and editor widths target 72ch.
- Added Telugu core, msg and pol catalogue coverage and moved static hints, card labels, query subjects and actions into translation keys. Placeholder checks passed during assembly. Language quality, remaining dynamic strings, statuses and interaction behaviour still need review.
- Finance inventory was extracted only. **No finance source changes or Prompt 18 captures**. Finish Prompt 17 verification before starting the finance pass. For finance preserve Indian number formatting and precision, separate debit and credit columns, align money right with tabular figures, keep totals visible and as the final mobile card, and use newest date then amount where supported.

## Evidence, errors and paused jobs

- `npm run typecheck` passed on the intermediate changes. `NODE_ENV=production npm run build` and `npm run erp:bundle-budget` passed on the work in progress. Initial transfer 226.2 KB gzip, 1,177 scripts, largest script 171.7 KB gzip. These checks did not catch the Holidays issue. `node scripts/i18n_coverage.mjs --check` and `node scripts/i18n_hardcoded.mjs --check` passed. Whole-project Hindi 100%, Telugu 48.2%, 38,297 keys, 781 hard-coded findings versus 785 recorded. `npm run lint` failed with the two Holidays errors above.
- `17-before` captured 129 of 132 full-page PNGs after retries. Architecture exceeded the 90-second test timeout on all three devices (up to 210,691 px on phone). Reviewed overview sheets and supplemental top/middle/end viewport images for Architecture and Parameters across all widths. Recreate missing full-page captures from the parent in a separate checkout, using a longer capture timeout in a disposable harness if necessary. No after comparison, accepted snapshot updates, completed mobile timings or Prompt 17 route ticks yet.
- Stopped the development jobs at the pause. The separate Node checkout ran an intermediate source copy and reported 36 passes, 422 cancellations and zero recorded failures before interruption. This is **not** a complete suite result. The mapped Playwright queue was stopped during desktop startup. The multilingual sweep produced four partial English route records before browser closure. An extended pre-change Architecture retry also stopped. No Prompt 17 job remains active. These jobs cannot resume in place. Restart them with fresh fixtures after the fix. Browser-closed messages after interruption are not regression verdicts.
- Local-only diagnostics include `reports/ui17/`, `reports/ui-shots/17-before/`, `reports/ui-coverage.md`, `/tmp/ui17-work/`, `/tmp/ui17-*.log` and the two prompts' route/spec lists in /tmp. These are disposable and may disappear on reset. The test copy in `/tmp/erp16-node` is stale. Two old scratch checkouts under /tmp (erp16-before and erp16-crawl) have sparse checkout excluding audit-reports for disk space. No test databases, environment configuration, credentials, generated screenshots, local scripts or build output belong in this checkpoint.

## Reproduction and remaining checks

Use Node 24, npm 11 and Chromium. Start from a clean branch off the remote checkpoint. Run `npm ci`, then `npm run dev` for API port 3000 and Vite port 5173. Alternatively use `npm run build` and `npm start`. Use disposable SQLite data. Run the Node suite in a clean checkout without a pre-existing dist directory for the deployment tests. Playwright replaces its fixture databases on ports 3100 and 3101. Run projects one at a time, separate CPU-heavy checks and allow extra server startup time on busy machines. Preserve any marked coverage report before regenerating it.

```bash
git fetch origin refs/heads/checkpoint/ui-light-17-20261216-0052
git switch -c resume/ui-light-17-checkpoint FETCH_HEAD
npm ci
# Fix Holidays first, then verify
npm run lint
npm run typecheck
ERP_TEST_TIME_FACTOR=3 npm test
NODE_ENV=production npm run build
npm run erp:bundle-budget
node scripts/i18n_coverage.mjs --check
node scripts/i18n_hardcoded.mjs --check
npm run erp:secret-scan
test -f reports/ui-coverage.md || npm run ui:coverage
awk -F' *[|] *' '$4=="17" {print $3}' reports/ui-coverage.md > /tmp/ui17.routes
awk -F' *[|] *' '$4=="17" {print $5}' reports/ui-coverage.md | tr ',' '\n' | sed 's/^ *//;s/ *$//' | sort -u > /tmp/ui17.specs
wc -l /tmp/ui17.routes /tmp/ui17.specs
export PW_EXE=/usr/bin/chromium
export PAGES_ROUTES_FILE=/tmp/ui17.routes VISUAL_ROUTES_FILE=/tmp/ui17.routes
export A11Y_ROUTES=/tmp/ui17.routes MAN_ROUTES=/tmp/ui17.routes
for project in desktop tablet mobile; do
  npm run test:e2e -- --config=playwright.local.config.js --project="$project" --update-snapshots=none $(cat /tmp/ui17.specs)
  UI_SHOTS_ROUTES=/tmp/ui17.routes UI_SHOTS_TAG=17-after npm run ui:shots -- --config=playwright.local.config.js --project="$project"
done
```

Check all new tables, status labels, action bars, disabled form sections, phone cards, empty and error states and the Messages layout. Some legacy specs assume tablet uses the desktop layout. Investigate actual failures without weakening assertions. Inspect the longest real labels at 360 and 820 px in all three languages, test 44 px targets and bottom navigation clearance, and compare every before/after route. Measure the two heaviest pages on mobile Fast 3G including skeleton and long tasks. Record findings, server-sort exceptions and times in NOTES-ui.md. Mark only verified rows or document code-only reasons. Follow the visual review process in docs/erp/E2E_EVIDENCE.md. Use the same process for Prompt 18, starting with 18-before captures on the completed Prompt 17 build. The requested final implementation commit subjects are `ui-light 17: core, msg and pol pages` and `ui-light 18: fin pages`.

---

# Prompt 16 · Users, access and administration

**Status on 15 December 2026 UTC** — [PR #167](https://github.com/sahaainfra/ERP_SAP-CLS/pull/167) is ready for independent review. All six official visual tests passed against the proposed references. Independent approval and a passing dependency review remain outstanding. Check the current GitHub review and CI results before merging. Prompts 17 and 18 are queued in order.

## Source and recovery

- Repository [sahaainfra/ERP_SAP-CLS](https://github.com/sahaainfra/ERP_SAP-CLS). The fetched branch `checkpoint/ui-light-16-20261215-1631` matched `2445442003ea907a8b3354368ee9ff3d09b9370a` exactly. A second remote lookup confirmed the same SHA. The checkpoint remains unchanged.
- Work continued on `resume/ui-light-16-verified` in `/workspace/ERP_SAP-CLS-p16`. The comparison base for the complete change is `fc63c5029a9436b4f652ce004605132cfc11aae3` on the original main line. The earlier checkout was left in place. The branch was pushed for review. Commit `349ef1449` contains the resumed implementation and `db51897c4` contains only the proposed visual references.
- Check `git status -sb`, `git log -4` and `git merge-base --is-ancestor 2445442003ea907a8b3354368ee9ff3d09b9370a HEAD`. Recover the latest work from the GitHub branch or, after merge, from main. The original offline bundle stops at `349ef1449`. The incremental review bundle includes the subsequent fixes and screenshots. It needs the original checkpoint in the receiving clone. Use these fallback commands with the review bundle in the current directory.

```bash
git fetch origin refs/heads/checkpoint/ui-light-16-20261215-1631
test "$(git rev-parse FETCH_HEAD)" = 2445442003ea907a8b3354368ee9ff3d09b9370a || exit 1
git bundle verify ui-light-16-review.bundle
git fetch ./ui-light-16-review.bundle refs/heads/resume/ui-light-16-verified
git switch -c recovered/ui-light-16 FETCH_HEAD
```

- The original Prompt 16 attachment and previous ignored evidence were unavailable. Scope was recovered from the checkpoint handoff, route inventory, project documentation and `docs/ui/light-theme-spec.md`. Evidence was recreated. Dependencies, temporary test databases and synthetic accounts were sufficient for all local checks. No production credentials or database were needed.

## Goal and decisions

Prompt 16 of 31 covers nine administration and 21 IAM routes. LoginPage is excluded. Preserve the approved design, role checks, data, API contracts, workflows and validation. No server, schema, migration, seed or dependency changes were made. The verification reruns exceeded the original three-hour estimate.

- Reuse the shared header, overflow actions, KPIs, forms, phone action bars, loading and retry states and tap-to-read text. Keep 44 px touch targets, 16 px phone inputs and the shared 600, 1200 and 1600 px breakpoints. The detailed rules are in `NOTES-ui.md` under Prompt 16.
- Only complete local tables use local ordering. Paged Users, Roles and organisation screens keep server sorting. Bounded reports and histories retain server order. Effective permissions exports the complete filtered set across the 100-row display window. Editable matrices, bulk data and geofence coordinates retain meaningful order.
- The three languages have matching key and placeholder sets. Dynamic actions, history and field labels are localised without translating stored values. First and last tabs remain reachable, delayed list reloads restore rule focus and populated backup timestamps fit. A small shared shell change prevents a translation refresh from overwriting the active page title.
- The initial connector pull time now represents the start of the Indian business day in UTC. It previously fell in the future before 05:30 IST. The sign-in test only extends a verified lock on disposable fixture data. Production lock duration and validation are unchanged.

## Verification and review

- The earlier production build, bundle budget (225.6 KB gzip), lint, type check, 56 focused tests, route declarations, E2E isolation and secret scan passed. The full Node run used the input checkpoint in a separate clean checkout. It had 2,362 passes, seven failures, 17 skips and zero cancellations. All seven failures subsequently passed, including the original rollback test on port 3392 after removing its own stale test listener. The local full-suite result includes retries. GitHub subsequently ran all four unit shards on the corrected code. Separate service runs passed 15 PostgreSQL tests and 20 storage and antivirus tests.
- Latest browser results including retries across 47 files are 409 passed, 29 skipped and zero failed out of 438. Mobile passed all 138 applicable cases. Both the registry sweep at 360 px and the all-features 755-route crawl passed. The 29-route mobile axe run reported zero violations. A fresh seeded sweep on `704b9742a` covered all 180 combinations of language, route and 360 or 820 px width, including onboarding. All 18 scrolled action bars and 72 tab positions cleared their checks. The policy bar can still pass behind phone navigation on entry in English and Hindi. Both buttons remained reachable by keyboard and pointer in all three languages. The ignored coverage report includes all 30 new checks and 164 earlier ones.
- The initial Fast 3G medians were 3.972 s on Support and 4.455 s on Help. A repeat on `704b9742a` measured 3.914 s and 4.235 s respectively, with the boot shell around one second and a longest main-thread task of 138 ms across the six new cold visits. See `NOTES-ui.md` for individual runs and limitations.
- All six original visual failures stopped at `/admin/control`. All nine captures of that page matched the pre-change build exactly. The PR proposes 261 updated desktop references and 261 new tablet images. With the tracked references on `db51897c4`, both official projects passed all three themes and 522 comparisons with snapshot updates disabled. See `NOTES-ui.md` for the first run and subsequent checks.
- The local reproduction of CI shard 4 exposed a date mismatch in `tests/bill-p626.test.js`. The invoice fixture now uses an explicit UTC timestamp on the test's business date. All three tests in the file passed under the real clock, coverage, the India–UTC day boundary and both fixed CI dates. No application code changed in this fix.
- All four GitHub unit shards passed on `463eccee4` in run `49667403704`. The combined static job failed. A local reproduction identified a stale UI page audit, 30 new Hindi and Telugu glossary findings and growth in hard-coded platform labels. Regenerating the audit, retaining the required Latin acronyms and reusing existing English catalogue entries for Settings and date presets fixed those three checks locally. The thresholds and proposed PNGs are unchanged. The seven focused test files passed all 49 tests.
- On `704b9742a49e9985f6f0cd7f32f894897ad4c020`, the production build passed with a 226.0 KB gzip first download against the 350 KB budget. All 26 local regression stages passed with `--skip-e2e --skip unit-api`, including the three previously failing checks and the cross-company probe. The changed-file coverage gate passed for all 15 eligible files using the combined shard and focused coverage. The separate desktop and tablet runs repeated all 522 comparisons successfully with updates disabled.
- [Actions run 49673499164](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49673499164) on that commit passed 11 of 12 executed jobs, including all four unit shards, the combined static checks, security and verify. [Dependency review](https://github.com/sahaainfra/ERP_SAP-CLS/actions/runs/49673499164/job/153003607301) reported that GitHub did not support the operation on this repository. The same issue occurred on two earlier runs. The dependency comparison API returned HTTP 403. A repository admin should check the [Dependency graph setting](https://github.com/sahaainfra/ERP_SAP-CLS/settings/security_analysis) and access, then rerun the failed check on the latest head. The manifests and lockfile are unchanged from the base.

## Next step

Check `gh pr view 167 --json headRefOid,reviews,reviewDecision,mergeStateStatus,statusCheckRollup`. Wait for an independent approving GitHub review naming the light, dark and high-contrast images, as requested. Follow `docs/erp/E2E_EVIDENCE.md` §3 to record the reviewer and approved commit. Resolve outstanding checks, then merge PR #167 into main and verify the resulting commit. Preserve the checkpoint.

Only after Prompt 16 is verified, proceed with `17-company-set-up-messages-and-policies.md`. The attachment is outside Git. Start by reading carry-over notes and the 44 core, msg and pol rows and by capturing the 17-before images. After Prompt 17 has been completed and verified, follow the separate attachment `18-finance.md`. Neither later prompt has been started.

## Evidence and jobs

- Local verification jobs finished. Check GitHub Actions for the latest run on the current PR head. The local shard 4 diagnostic on the pre-fix commit was saved to `/tmp/p16-shard4.log`. Disposable local tests require fresh workers after a reset. Do not restart an active run on the same database.
- The original pre-proposal archive `/workspace/ui-light-16.zip` contains the review viewer, 90 standard pairs, 39 additional enabled or signed-in pairs, phone language captures, proposed visual references, pixel results, measurements, browser case histories, summary and coverage. Extract it and open `index.html`. Only the proposed baseline PNGs are tracked. The other evidence, profiles, local configuration, databases and credentials are excluded from Git. The supplement `/workspace/ui-light-16-verification.zip` records the later checks on `704b9742a` and the SHA-256 digests of 522 proposed images and 261 originals. Fresh speed, layout and keyboard measurements are in `/workspace/ui-light-16-recheck.zip`. The recovery bundle is `/workspace/ui-light-16-review.bundle`.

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
