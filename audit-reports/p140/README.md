# P140 Master Change Requests

Route `/admin/master-data/change-requests` requires `mdm.record.view` and company flag `ff.mdm.p0601`. Baseline `e907b4bf`. Implementation `267b6890`. The [06.01 completion record](../../docs/erp/COMPLETION/06.01.md), [06.06 rate contract](../../docs/erp/COMPLETION/06.06.md), W03 floorplan references and registered services supplied the available contracts. The standalone prompt contract, M-MDM contract and execution guide were unavailable.

## Acceptance

A designated steward inspected a pending request and returned it through the approval workflow. The purchase manager retained the option to resend without a correction. Entering a short correction disabled Send again and explained the minimum. A failed resubmission retained the correction and a successful retry displayed it on the request. The same test withdrew a separate request after a simulated outage and verified the withdrawn count. Touch projects measured a 44-pixel minimum for Send again, and keyboard Tab reached it from the correction field. The service tests cover version conflicts, effective dates, merge history, restricted fields and cross-company access.

ACCMGR saw both menu entries. EMP was denied both direct routes and had neither menu entry. Turning off the company flag removed both entries for ACCMGR and blocked both direct routes. The requests worklist retains the 500-row display limit and reports the full matching count.

The production build, type check, scoped lint and all 14 service tests passed. The desktop and phone browser suites passed 11 cases with one redundant mobile crawl skipped. The targeted workflow passed on all three devices, including keyboard focus and touch-target checks. The synthetic CPWD import reconciled two source pages, passed the existing Excel validation, committed the selected item and left its edition in Draft. [Staging instructions](../../docs/erp/CPWD-SOR-STAGING.md).

## Browser evidence

Role shown: SE (designated partner steward).

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before/desktop.png) | [After](after/desktop.png) |
| Tablet 768 × 1024 | [Before](before/tablet.png) | [After](after/tablet.png) |
| Phone 360 × 740 | [Before](before/mobile.png) | [After](after/mobile.png) |

Three of nine comparisons against this route’s stored screenshots passed. All three themes passed at 768 pixels. All three exceeded the repository’s 1% difference threshold at 360 and 1280 pixels. The brief identifies no approved page and device pair. Owner review of the [six visual differences](visual-diffs/) is pending.
