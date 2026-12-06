# P141 Duplicate Candidates

The route `/admin/master-data/duplicates` lists candidate pairs for the selected master, with confidence score, match rule, record status and resolution. The default is open partner candidates. Compare displays the server-filtered fields for each record and selects the higher-quality record as the initial survivor. Asking for a merge sends a change request through the existing approval chain.

Baseline `e907b4bf`. Implementation `8766ad02`. The [MDM completion record](../../docs/erp/COMPLETION/06.01.md), [form floorplan](../w03/floorplans/form-SYSADM-mobile.png), service, validators and role policy supplied the available contracts. The standalone prompt contract, M-MDM contract and execution guide were unavailable.

## Acceptance

| Scenario | Outcome |
| --- | --- |
| Comparison draft | Reopening after Escape starts with a blank justification. The selected survivor and explanation stay in the same dialog through a recoverable decision failure. Blank or too-short reasons disable submission. |
| Dismiss and retry | After a simulated service outage, PROCMGR saw the error and retained the reason. Retry marked the pair as different. The open queue became empty, and the resolved filter showed the saved reason. A subsequent scan surfaced a simulated error and succeeded on retry. |
| Concurrent decision | ACCMGR opened the pair before the other user dismissed it. Its later merge request received a conflict and produced no merge request in the worklist. A mismatched candidate ID was also rejected by the service. |
| Approved merge | PROCMGR chose the survivor and submitted a merge. The designated partner steward and accounts manager approved it. The merged record, references and link to the survivor remained available. |
| Menu and permissions | With company flag `ff.mdm.p0601` enabled, PROCMGR could navigate from the menu or direct link. AUD could compare with read-only survivor controls. EMP lacked `mdm.governance.view` and was denied both entry points. Disabling the flag hid the link and blocked direct access. |
| Small screens and keyboard | The survivor choice sits above the comparison table and each stacked value identifies its record. Dismissal focuses the reason field. Escape closes the idle comparison. The dismissal action met the 44-pixel touch target and the page fit the viewport. |

This page uses the governed record and approval APIs. Edition dates, import identity and rate provenance remain with their existing services. The CPWD PDF staging and Excel import implementation was verified in [PR #90](https://github.com/sahaainfra/ERP_SAP-CLS/pull/90).

## Browser evidence

The seeded company had a pair of similar synthetic partners. The screenshots show the procurement manager’s comparison and dismissal form.

| Chromium viewport | Original comparison | Updated comparison | Dismissal |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](before/04-duplicate-compare-merge-desktop.png) | [After](after/04-duplicate-compare-merge-desktop.png) | [Reason](after/05-review-reason-desktop.png) |
| Tablet 768 × 1024 | [Before](before/04-duplicate-compare-merge-tablet.png) | [After](after/04-duplicate-compare-merge-tablet.png) | [Reason](after/05-review-reason-tablet.png) |
| Phone 360 × 740 | [Before](before/04-duplicate-compare-merge-mobile.png) | [After](after/04-duplicate-compare-merge-mobile.png) | [Reason](after/05-review-reason-mobile.png) |

The registered-route screenshot suite visits the list under a super administrator. The stored tablet references passed in all three themes. The stored phone and desktop references exceeded the 1% pixel threshold in each theme. See the [six difference images](visual-diffs/). The brief identifies no approved page and device reference.

All nine list comparisons against fresh screenshots of main at `e907b4bf` passed in the same Chromium build. The production build, type check, scoped lint and 13 service tests passed. The desktop and phone suites passed 11 cases and skipped one redundant mobile crawl. The targeted tablet workflow also passed.
