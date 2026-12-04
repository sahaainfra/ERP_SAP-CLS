# P035 Effective Permissions

The W02 / M-IAM route `/admin/effective-access` uses the Form floorplan. The baseline was GitHub main at `1ef23e7a12dfa2923d4b4174118807d97fab06ba`. The implementation is `9e825aa99dfcc1287045e7f7efc63faaeda14d63`. The standalone Prompt Contract, M-IAM contract and execution guide were unavailable in the checkout. Verification followed the supplied brief, repository UI audit and existing access tests.

## Scope and behavior

On the baseline, selecting a record type without its number left the person-wide result and CSV action visible. At each viewport the row-count assertion expected zero and received one. The candidate displays a record-number hint, suppresses the report and export until the scope is valid, and requests the result automatically when ready. Changing record type clears the previous number. The untouched form makes no effective-permissions request. Visible labels and 44 px controls support selecting the person and optional record.

The report now applies the actor's company boundary before returning record metadata. A record belonging to another company and a missing record both receive a 404. A service regression assertion checks the status, message and absence of a data payload. The change is confined to the permissions explanation path. Its sole production caller is the IAM effective-permissions service. Same-company project decisions continue through the existing grant engine.

The existing sensitive CSV export retains its filename, columns and encoding. The browser scenario compared the download with the filtered service rows and verified the export audit row count and selected record scope. A simulated 503 displayed the correlation ID, retained the input and permitted retry against the real service. This page reads effective permissions and logs exports. It does not change role assignments or submit approvals.

## Device evidence

| ITADM viewport | Focused browser result | Baseline | Candidate |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | 3 passed | [Original](screens/before-desktop.png) | [Updated](screens/after-desktop.png) |
| Tablet 768 × 1024 | 3 passed | [Original](screens/before-tablet.png) | [Updated](screens/after-tablet.png) |
| Phone 360 × 740 | 3 passed | [Original](screens/before-mobile.png) | [Updated](screens/after-mobile.png) |

ITADM held iam.role.view with ff.iam.p0204 enabled. The direct route and menu entry were available. PM was denied, and disabling the company flag gated direct access and removed the entry.

## Verification and review

The production build, type check, scoped lint, 5,327 route declarations and 55 service and access checks passed. The latter include session expiry, onboarding restrictions, suspension, deactivation, role revocation and project isolation. All nine focused browser scenarios passed. The roles, segregation-of-duties, project-isolation and route crawl suites passed 17 checks, including the existing same-company record comparison and desktop accessibility scan. The repeated mobile crawl was skipped.

Visual acceptance is pending. Seven of nine stored snapshots exceeded tolerance at the pinned baseline. The candidate exceeded tolerance on all nine combinations of light, dark and high-contrast themes at 360, 768 and 1280 px. The light and dark 1280 px comparisons newly exceeded tolerance. Review the form layout and visible field labels using the device evidence before approving replacement snapshots.
