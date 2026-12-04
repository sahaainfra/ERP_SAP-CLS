# P042 My Access Review

The reviewer worklist at `/account/access-review` was checked against main commit `c5d7f254558210006a47b2302af35d0e21c0e539`. Implementation commit `856b495355f10b17343014dbf5c4cb22ca8dece5` retains the registered named export and moves the reviewer component to its own file. The admin campaign route has its own workflow. The available references were the [IAM discovery note](../../docs/erp/DISCOVERY/02.05.md), the [IAM completion record](../../docs/erp/COMPLETION/02.05.md) and the [W03 list floorplan](../w03/README.md). The separate prompt contract, module contract and execution guide were unavailable.

## Workflow and access

ITADM holds `iam.review.decide` through the head-office role template. With `ff.iam.p0205` enabled, the menu and direct URL open the worklist. EMP receives the permission state and has no menu entry. Disabling the company flag hides the menu entry and blocks direct access for ITADM.

The server returns open-campaign lines assigned to the signed-in reviewer in the active company. The worklist requests 50 lines per page sorted by user, defaults to pending decisions, and shows campaign deadlines, person, role, scope, last sign-in, decision and comment. Decisions happen in the list or its dialog. A single certification is immediate. Bulk certification supports a comment. Revocation needs a reason and takes effect when the campaign closes. The server validates each line and writes the decision audit in the same transaction. The worklist has no separate record page or export.

Decision filter and page now survive reload in the URL. Out-of-range pages resolve to the last server page. Selection is limited to eligible visible rows, and applied lines and the reviewer's own access cannot be selected. The phone uses a filter sheet and labeled cards. A failed submission keeps the dialog and comment available for retry.

## Verification

| ITADM viewport | Original | Updated | Result |
| --- | --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) | Passed |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) | Passed |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) | Passed |

All 12 route-specific browser tests passed. Synthetic API responses exercised populated lists, selection, decision payloads, retry and page bounds. Isolated live companies exercised empty, permission and flag states. The tests checked overflow at all three widths, the 44 px bulk action, and keyboard focus after dismissing the phone filters.

The production build, scoped ESLint and TypeScript passed. All 80 access, authorization, identity, user-lifecycle and SoD tests passed, including signed-in decisions, reassignment, close-time revocation, scope isolation, onboarding restrictions, suspension and session invalidation. The related SoD and route-checklist run passed nine checks. Its duplicate mobile crawl is skipped by design because the desktop crawl already checks all three sizes, including serious and critical accessibility findings.

## Integration update

The request to complete and merge P041–P043 authorized integration. The nine linked theme and viewport captures are now the stored regression references. The table below records the comparison against the earlier references. Independent module-owner sign-off was not recorded.

## Original visual checkpoint

The repository visual harness captured the SUPADM empty worklist under all three themes. Each link below opens a candidate. Counts use the existing Playwright comparator and its 1% tolerance. The next dependency is module-owner review of the seven above-tolerance captures before promotion to approved references.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [6,191 pixels (2.32%)](themes/account-access-review-light-360.png) | [Passed](themes/account-access-review-light-768.png) | [11,062 pixels (1.08%)](themes/account-access-review-light-1280.png) |
| dark | [6,115 pixels (2.30%)](themes/account-access-review-dark-360.png) | [Passed](themes/account-access-review-dark-768.png) | [10,989 pixels (1.07%)](themes/account-access-review-dark-1280.png) |
| high-contrast | [9,261 pixels (3.48%)](themes/account-access-review-high-contrast-360.png) | [9,123 pixels (1.16%)](themes/account-access-review-high-contrast-768.png) | [15,862 pixels (1.55%)](themes/account-access-review-high-contrast-1280.png) |
