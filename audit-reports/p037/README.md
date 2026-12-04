# P037 · Segregation of Duties Rules

At baseline `311a68e086f8d285acf5e35e38320a7ec5e805f9`, ITADM could search for SOD-07 and open it, but browser Back lost the filtered list. The regression reproduced in Chromium on all three devices. Implementation `8608507e0de1673e0187adb61323f03b65c02cd9` gives the filtered list and the selected rule a shareable address. Opening detail focuses its heading. Returning to the list restores focus to the originating button.

## Behavior and scope

The Administration menu entry and direct URL `/admin/sod/rules` require `iam.sod.view` and the company flag `ff.iam.p0205`. ITADM can inspect rules and SYSADM can request changes under `iam.sod.manage`. A rule defines two sides, scope, severity, conditions, on/off state and open violation count. Detail links to the violations report and includes history.

The list reads `GET /iam/sod-rules` with code ordering, a 25-row page size, search and severity. The detail and simulation read company-scoped endpoints. Rule creation, edits and switch-off requests enter the existing auditor/director approval workflow. The route has no export action.

| Case | Expected outcome and evidence |
| --- | --- |
| Filter, detail and browser history | Search narrows the ten standard rules to SOD-07. Back returns to the filtered row. Reload retains the search. |
| Deep link and paging | A warning filter matches the server count and rule identity. Page 99 resolves to the last page. Closing a directly linked rule keeps the filter. |
| Empty and unavailable | A 503 shows the request correlation ID and retry. Recovery for the same unmatched search displays No rules. English and Hindi supply the new labels. |
| Access | ITADM can enter through the menu and direct link. PM receives the permission state. The disabled company flag hides the menu entry and gates direct entry. Another company cannot read the selected rule ID. |
| Simulation and approvals | A synthetic person with no conflicts can try the PM role. A switch-off request keeps SOD-07 on while approval is pending. The existing flow also checks that the requester cannot approve and an auditor can activate a proposed rule. |

## Device evidence

| ITADM viewport | Before | After |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Original](screens/before-desktop.png) | [Candidate](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Original](screens/before-tablet.png) | [Candidate](screens/after-tablet.png) |
| Phone · 360 × 740 | [Original](screens/before-mobile.png) | [Candidate](screens/after-mobile.png) |

The phone uses the shared Filters sheet and the table has a named, keyboard-focusable scroll region. The route uses the shared touch-target sizing. The screenshot comparison ran separately under the repository's SUPADM fixture. All nine light, dark and high-contrast comparisons exceeded the 1% tolerance on both baseline and candidate. The brief records no approved device reference. The next dependency is page-owner visual review.

The supplied P037 brief, the existing list-report components and the [02.05 completion record](../../docs/erp/COMPLETION/02.05.md) provided the route contract. Standalone prompt, M-IAM and execution-guide files could not be located.

## Verification

All nine route cases passed across the three devices. The production build, type check, scoped ESLint, and declaration check for 5,327 routes passed. All 51 SoD, client-access, authorization and user API tests passed. Eleven related browser checks passed, including the role-approval workflow, route accessibility crawl and signed-in project isolation. The suite intentionally skips its duplicate mobile crawl. The initial isolation run lacked the IAM login server. Both isolation cases passed when rerun with the repository's two-server configuration.
