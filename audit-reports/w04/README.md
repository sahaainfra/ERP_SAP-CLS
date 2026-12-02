# W04 workforce attendance validation

Review the employee's own punch on an approved site deployment. A lost acknowledgement after the server accepts a punch can leave the employee unable to tell whether to retry. The page now queues that attempt with its original idempotency key. When sync removes the command, the page reads the employee's current attendance again.

| Reproduced on W03 | W04 control |
| --- | --- |
| Chromium allowed the check-in POST to commit, then dropped its response. The assertion that the employee saw a queued punch timed out after five seconds. The shared API client returned a NETWORK error, which the page displayed as a form error. | Disconnect after the commit, observe the queued punch, reconnect and compare the sync command ID with the original POST key. The sync result must be APPLIED. The open page must offer Punch OUT and show one record. After check-out it must show two. |
| The period-lock fixture checked the register and its outbox event. | The same two employees move from two open and zero locked in payroll readiness to zero open and two locked after supervisor regularisation and HR lock. The existing lock replay and arrears assertions still apply. |

## Review scope

Parent W03 commit `45fe04132f36da483c3bfe513a1f2d853c0a4015`. Implementation commit `c7cb02742a528b131e34b6ac8497798acdfd381e`. Use `git diff 45fe041..c7cb027` for the implementation. The two changed runtime files are the HR punch page and shared offline enqueue function. Existing callers that omit the command ID still receive a generated one.

Scope follows the repository's M07 audit, D-339 browser-evidence gap, registered HR routes and completion records for parts 07.01, 07.04, 07.05, 07.06 and 24.02. The separate PROMPT-CONTRACT.md, Prompt Index, execution guide and account handover template were unavailable. This handover follows the adjacent wave reports and the repository's Playwright and API contracts.

## Role and device evidence

The browser fixtures use synthetic identities, Chromium at 1280 × 800 and touch emulation at 360 × 740. Geolocation is simulated.

| Role and route | Assertion | Desktop | Phone |
| --- | --- | --- | --- |
| HR manager, `/hr/employees/new` | Duplicate check during registration. The wizard suite also submits a record and has a second HR manager approve it. | [Desktop](screens/registration-desktop.png) | [Phone](screens/registration-mobile.png) |
| Employee, `/att/punch` | Check-out following replay of the accepted check-in. | [Desktop](screens/retry-checkout-desktop.png) | [Phone](screens/retry-checkout-mobile.png) |
| Supervisor, `/att/approvals` | Missing check-out submitted for regularisation appears in the approval queue. | [Desktop](screens/approvals-desktop.png) | [Phone](screens/approvals-mobile.png) |
| HR manager, `/att/lock` | Approved attendance period locks. | [Desktop](screens/lock-desktop.png) | [Phone](screens/lock-mobile.png) |
| Payroll, `/payroll/register` | The payroll run uses locked attendance. HR and finance approve it and a held employee remains visible. | [Desktop](screens/payroll-desktop.png) | [Phone](screens/payroll-mobile.png) |

The accompanying checks also exercise site engineer kiosk access, employee access restrictions, the supervisor's crew, project manager roster changes, geofence decisions, device revocation and offline validation. Registration, punch replay and payroll computation use independent fixtures. The lock-to-readiness assertion exercises both modules against the same database.

## Dependencies and rollback

The deployment comes from HR. The site supplies the geofence, the attendance assignment supplies the shift and the offline engine supplies durable commands. The register reads accepted punches and approved corrections. The period lock publishes `att.period.locked`; payroll reads the locked daily rows and treats subsequent attendance adjustments as arrears.

W02 (#42) and W03 (#43) were open drafts at validation. Review them in order and rerun the affected checks on the accepted integration base before W04 exposure. Owner A reviews the register, replay and payroll handoff. Owner B reviews the employee flow on desktop and phone. Use the existing HR and offline feature flags and the normal acceptance process.

Rollback by reverting the implementation commit. The queue command schema and stored attendance use the existing formats. Retain already-recorded punches and pending device queues. Validation used a detached checkout under /tmp with its own SQLite databases and screenshot output.
