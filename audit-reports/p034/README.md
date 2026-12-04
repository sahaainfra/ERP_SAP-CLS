# P034 Assignments

The W02 / M-IAM route `/admin/assignments` uses the list report floorplan with a documented exception for its hand-built table and phone cards. Baseline `1ef23e7a12dfa2923d4b4174118807d97fab06ba`. Implementation `69fe36469ccc8df7b95ddb986b33e2795b94cdce`. The standalone Prompt Contract, M-IAM contract and execution guide were unavailable in the checkout. Verification used the attached brief and the repository’s list report and access tests.

## Device evidence

| ITADM viewport | Result | Original | Updated |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | 3 scenarios passed | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet 768 × 1024 | 3 scenarios passed | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone 360 × 740 | 3 scenarios passed | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

On the baseline, opening the ITADM list triggered user, role and organization lookup requests for the hidden management form. The candidate makes those requests only when the form is available. The read-only fixture exercised 26 active assignments across two pages and one ended assignment. Its filtered row matched the server result. Search, status, scope and page survived navigation. The phone used a filter sheet. PM was denied. Disabling ff.iam.p0204 hid the ITADM menu entry and gated the direct link.

For SYSADM, the person deep link preselected the eligible user even outside the initial options page. A failed request displayed its correlation ID and retained the reason. A retry sent the expected user, period and scope to the approval service. Ending the last active assignment on page two returned the list to page one. The route has no file export. The approval chain and server-side permission checks use the existing services.

## Verification

Production build, type check, scoped lint, and registration of 5,327 routes passed. The 55 access and IAM checks passed, including scoped access, expiry, suspension, deactivation and role revocation. Nine focused Playwright cases passed. Related roles, segregation-of-duties, project isolation and route crawl suites passed 17 checks, including approval and ending of a project assignment. The duplicate mobile crawl was skipped.

Visual approval is pending. All nine combinations of light, dark and high contrast at 360, 768 and 1280 px exceeded the stored screenshot tolerance on both baseline and candidate. The populated ITADM images above are provided for page-owner review.
