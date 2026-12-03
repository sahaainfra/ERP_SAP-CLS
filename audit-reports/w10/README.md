# W10 contracts, QS and billing

Review the subcontractor bill at its period cutoff and when Finance returns a payable reference. W10 starts from accepted main commit `c20e3c6`, which contains W05, W06 and W07. The implementation diff is `git diff c20e3c6..3671f61`. The contract and measurement engines supply the quantities and rates.

| Reproduced on the baseline | Verified control |
| --- | --- |
| A subcontractor claimed 60 verified units. The client had certified 55 by the period end and five on the next day. With the contract's blocking rule enabled the earlier preview returned HTTP 200. | The earlier preview returns 400. Advancing the cutoff by one day gives 60 client-certified, 60 QS-verified and 60 billed at ₹800, or ₹48,000. |
| Replaying the same AP reference incremented an approved bill's version from 4 to 5. | Replay preserves the version and the reference. A conflicting reference is refused. |

## Reconciliation

- **Agreed work and changes.** The work order links to the client BOQ. Its approval chain checks the budget and margin. A client bill can include an extra item after variation approval. The measurement book exercises independent checking, certification and locking.
- **Client bill.** Two BOQ lines yield ₹123,000 and ₹300,000. GST of ₹76,140 less ₹76,100 of deductions, including ₹21,150 retention and ₹32,300 advance recovery, gives ₹423,040 net. In a separate client certification fixture, rejecting two units at ₹6,000 reduces gross from ₹420,000 to ₹408,000. GST of ₹73,440 less deductions of ₹42,300 gives ₹439,140 certified net.
- **Subcontractor bill.** Verified gross of ₹88,000 plus ₹15,840 GST less ₹39,040 in recoveries gives ₹64,800. In the successive-bill fixture, 60 units at ₹800 followed by 20 units gives ₹48,000 previous and ₹16,000 current, or ₹64,000 cumulative. The earlier back-charge is deducted once. The cutoff regression compares the three quantities on the same BOQ item.

## Roles and devices

| Fixture and role | Desktop | Touch phone |
| --- | --- | --- |
| Effective variation order, commercial manager | [Desktop](screens/variation-desktop.png) | [Phone](screens/variation-mobile.png) |
| Joint measurement, site engineer | [Desktop](screens/measure-desktop.png) | [Phone](screens/measure-mobile.png) |
| Measurement signature, subcontractor | [Desktop](screens/sign-desktop.png) | [Phone](screens/sign-mobile.png) |
| Client certification, QS | [Desktop](screens/cert-desktop.png) | [Phone](screens/cert-mobile.png) |
| Approved subcontractor bill, QS | [Desktop](screens/sub-desktop.png) | [Phone](screens/sub-mobile.png) |

The route fixtures exercise contract variations, work orders, the measurement book, quantity reconciliation, client bills, client certification and subcontractor bills. See [check results](checks.txt) and [baseline fixture IDs](fixtures.txt). Chromium used 1280 × 800 desktop and 360 × 740 touch emulation with synthetic companies in an isolated worktree.

## Review and rollback

W11 consumes the approved subcontractor bill and returns its AP reference. Commercial and QS owners review the cutoff before exposure. Revert the two implementation commits to roll back. Existing approved bills keep their recorded amounts and quantities. The separate prompt contract, Prompt Index, execution guide and account handover template were unavailable; scope follows the repository audit for contracts and billing and the prior wave handovers.
