# P036 · Legacy Access Comparison

At baseline `1ef23e7a12dfa2923d4b4174118807d97fab06ba`, ITADM could select Next and export the previous page while the next request was pending. Chromium reproduced this on all three devices. Implementation `984a2e7d2cb7e2ad1d3eca636aabd0c439e56e34` enables CSV only when the current request has settled successfully with rows. A failed read offers retry with the same parameters.

## Route and scope

The Administration menu and direct URL `/admin/legacy-access` require `iam.role.view` and company flag `ff.iam.p0204`. The W02 list report calls `useLegacyComparison`, which reads `GET /api/v1/iam/legacy-comparison`. The verdict and totals describe the company. The role mapping explains legacy aliases. Search and result filters narrow the paged user table. Its five classifications are Same, New permissions only, Lost access, Gained access and Role not mapped.

The user table has no record-detail link. The navigation test opens Roles and uses browser Back to check restoration. Search, result, page and page size can be shared in the URL. The phone filter sheet uses the existing audit-list controls. Both table regions have accessible names and accept keyboard focus.

## Functional evidence

| Check | Expected and observed |
| --- | --- |
| Report and isolation | An ITADM fixture with 26 users displays 25 rows on page one and one on page two. Another company's user is excluded. The company total stays at 26 when the result filter matches nobody. |
| Export and recovery | A delayed request disables Export CSV. An HTTP 503 displays its correlation ID and retry recovers page two. The test compares downloaded CSV bytes, all nine columns and quoted display name with the expected row, then checks that the sensitive-export audit records one row and page two. |
| Bounds and navigation | A deep link to page 99 resolves to the last page. Refresh and Back restore the list state. Entering a search keeps keyboard focus. |
| Menu and direct entry | ITADM can open the report with the flag enabled. PM receives the permission state. With the flag off, ITADM receives the feature-disabled state. Both restricted states omit the menu link. An empty company shows No users and disables export. |
| Automated verification | All nine route cases passed. All 55 access-client, authorization, users and IAM service checks passed, including onboarding restrictions and termination of sessions on suspension or deactivation. Production build, typecheck, targeted ESLint and the route declaration check passed. |

## Browser evidence

All captures use the ITADM role in Chromium on the populated Users section.

| Viewport | Before | After |
| --- | --- | --- |
| Phone · 360 × 740 | [Original](screens/before-mobile.png) | [Candidate](screens/after-mobile.png) |
| Tablet · 768 × 1024 | [Original](screens/before-tablet.png) | [Candidate](screens/after-tablet.png) |
| Desktop · 1280 × 800 | [Original](screens/before-desktop.png) | [Candidate](screens/after-desktop.png) |

The supplied brief and repository list-report conventions were used. Standalone prompt, M-IAM and execution-guide documents could not be located in the checkout.

Seventeen related role, separation-of-duties, scope and page-crawl checks passed. The suite skipped its duplicate mobile crawl by design.

**Visual approval is pending.** The repository's SUPADM screenshot suite exceeded its 1% pixel-difference tolerance on all nine width/theme combinations on both the pinned baseline and the candidate. The combinations cover light, dark and high contrast at 360, 768 and 1280 pixels. No additional combination started failing. There is no approved page/device reference in the brief. The next dependency is page-owner review of the visual evidence before accepting a reference.
