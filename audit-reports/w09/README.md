# W09 quality, HSE and closeout

The module catalogue assigns M18, M19 and M26. The older discovery report lists closeout pages as missing. This checkout serves commissioning, handover, defects liability and closure pages and the run opened each one with a synthetic company. The separate prompt contract, Prompt Index and execution guide were unavailable. This report uses the adjacent W05 handover format.

| Baseline evidence gap | Control in this branch |
|---|---|
| The existing closeout browser test opened the defects liability overview and checked a KPI. It ended before a user reported or assigned a complaint. | A project manager opens the period for a seeded issued handover, reports lobby seepage, assigns it to the site's own crew, reloads and sees the assignment. Completion remains blocked. |
| The closeout browser fixture had no screenshot capture, and it asserted only the handover item on the draft closure. | Desktop and mobile captures show the commissioning request, handover checklist, draft closeout and assigned DLP complaint. The draft has an OPEN PL_SNAPSHOT item. |

**Missing financial snapshot.** The draft closeout fixture has no approved, frozen project P&L linked. Its checklist identifies that gap. Finance owns the approved snapshot. The closure API fixture rejects a draft snapshot and accepts an approved, frozen one for the project. The financial figures in those tests are synthetic.

**Quality and HSE handoffs.** A rejected inspection request requires reinspection. The approved request releases its hold point. Sample references stay linked to goods receipt lines, with independent verification before release or rejection. The RMC suite traces a batch through its truck ticket and pour card to cube test results. The permit scenario covers gas-test suspension, resumption, handback and closure. The closeout API tests exercise rectification evidence, independent verification, warranty recovery and completion approval.

The test data, feature flags and output belonged to disposable test companies and databases under /tmp. Review W08 before accepting W09 and review the financial snapshot with Finance before any real project closeout. Reverting the W09 test commit removes its browser assertions and capture points.

Local branch `w09/closeout-validation` is stacked on W08 candidate `0b641b75`. The scoped test diff is `git diff 0b641b75 2eec91f0`. All fourteen W09 browser scenarios (seven each on desktop and mobile) passed. The run also repeated the missing-snapshot assertion on both devices. The six-module check ran 198 tests with 197 passes, zero failures and one existing W08 TODO. See [check results](checks.txt) and [baseline fixtures](fixtures.txt).

| Role or workflow | Desktop | Mobile |
|---|---|---|
| Quality engineer, inspection result | [desktop](screens/qa-inspect-desktop-4-inspection.png) | [mobile](screens/qa-inspect-mobile-4-inspection.png) |
| Inspection request after independent approval | [desktop](screens/qa-ir-desktop-2-approved.png) | [mobile](screens/qa-ir-mobile-2-approved.png) |
| Receiving inspection, accepted sample | [desktop](screens/qa-tests-desktop-3-passed.png) | [mobile](screens/qa-tests-mobile-3-passed.png) |
| HSE engineer, suspended permit | [desktop](screens/hse-permits-desktop-6-suspended.png) | [mobile](screens/hse-permits-mobile-6-suspended.png) |
| Quality engineer, commissioning certificate request | [desktop](screens/closeout-desktop-commissioning.png) | [mobile](screens/closeout-mobile-commissioning.png) |
| Project manager, handover checklist | [desktop](screens/closeout-desktop-handover.png) | [mobile](screens/closeout-mobile-handover.png) |
| Project manager, draft closure with open P&L evidence item | [desktop](screens/closeout-desktop-closure.png) | [mobile](screens/closeout-mobile-closure.png) |
| Project manager, assigned defects liability complaint | [desktop](screens/closeout-desktop-dlp-assigned.png) | [mobile](screens/closeout-mobile-dlp-assigned.png) |
