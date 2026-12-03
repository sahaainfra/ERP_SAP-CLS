# W05 data masters, tendering and estimates

A quantity surveyor can enter a grid or location against each measured line, and a checker can identify it on the released take-off. The printed sheet includes the measurement template alongside the dimensions and deduction. The bar bending schedule (BBS) print includes member count, bars per member and stored unit weight so a checker can reproduce each bar mark's weight.

The implementation is commit `fa1240142435c998f1cf442b4375304240131e8c`, based on W03 at `45fe04132f36da483c3bfe513a1f2d853c0a4015`. Use `git diff 45fe041..fa12401` for the scoped implementation. The production changes cover the take-off editor, its English, Hindi and Telugu field label, and the two print views. The existing optional location field supports earlier sheets. Computation and release still use the stored quantities and existing approval workflows.

## Regression evidence

| Assertion on the W03 fixture | W05 control |
| --- | --- |
| The API saved “Grid A & B” but the print response omitted it. The take-off editor also had no field for the line's location. | The print includes the escaped grid and the concrete volume template. In Chromium, the quantity surveyor saves Grid A1, reloads after design approval and reads the locked field and the printed row with 1.728 CUM. |
| A BBS row reported 100 bars and 532.8 kg but omitted the two counts that produced 100 and the kg/m used. The print assertion for those columns failed. | The printed row identifies C1 / B1, shape 00, 12 mm, 10 members × 10 bars, 6 m each, 600 m total and 0.888 kg/m. The 6–40 mm golden suite verifies weights to the gram. |

## Upstream and downstream reconciliation

- **Rate editions and estimates.** The draft DSR edition is excluded from selection. Activation fixes the edition. Updating item 5.1.2 from 8,000 to 8,650 in a new edition leaves the earlier analysis linked to its original item and 8,000 rate. A separate estimate fixture releases rate-analysis v2, blocks submission at the stale v1 rate and reprices to 9,210.56 before approval.
- **Tender amendments and award.** A seven-day extension updates submission and opening dates, records both changes and issues an addendum event. A scope amendment reopens preparation. The winning award fixture reconciles the letter of acceptance and value to the tender event and opportunity. With the existing project setup integration enabled in the fixture, two delivery passes produce one task for project controls. Project creation remains a subsequent business step.
- **Released quantities.** Changing six beams to eight increases the released BOQ quantity by 1.350 CUM. Applying the 7.128 CUM revision to the draft estimate yields 70,567.20 at 9,900 per CUM. Material explosion includes bill-of-resources wastage. BBS release writes requirements by diameter. The test compares revision deltas and the released project summary.

## Routes and screenshots

Chromium used desktop 1280 × 800 and phone 360 × 740 with touch emulation. Each link shows a synthetic company fixture.

| Role | Route and record | Desktop | Phone |
| --- | --- | --- | --- |
| Estimator | Schedule edition, `/admin/schedule-of-rates` | [Desktop](screens/sor-desktop.png) | [Phone](screens/sor-mobile.png) |
| Estimator | Tender addenda, `/bd/tender` | [Desktop](screens/addenda-desktop.png) | [Phone](screens/addenda-mobile.png) |
| Estimator | Award, `/bd/award` | [Desktop](screens/award-desktop.png) | [Phone](screens/award-mobile.png) |
| Estimator | Version comparison, `/est/estimate` | [Desktop](screens/estimate-desktop.png) | [Phone](screens/estimate-mobile.png) |
| Quantity surveyor | Take-off editor, `/est/takeoff` | [Desktop](screens/editor-desktop.png) | [Phone](screens/editor-mobile.png) |
| Quantity surveyor | Released take-off, `/api/v1/est/takeoffs/:id/print` | [Desktop](screens/takeoff-desktop.png) | [Phone](screens/takeoff-mobile.png) |
| Quantity surveyor | Released BBS, `/api/v1/est/bbs/:id/print` | [Desktop](screens/bbs-desktop.png) | [Phone](screens/bbs-mobile.png) |

See [checks.txt](checks.txt) for fixture hashes, commands and results. The run used the module audit for M06, M08 and M09, the repository's route and workflow definitions and its existing API and Playwright fixtures. The separate prompt contract, prompt index, execution guide and account handover template were unavailable. The adjacent wave handover supplies the reporting format. Test databases, generated screenshots and browser output were isolated under /tmp.

## Acceptance and rollback

The BBS golden fixture still records quantity-surveyor review as pending. Its unit weight rounds down to three decimal places, its shape 51 convention uses two hooks and three 90° bend deductions (D-872), and its shape lengths exclude laps (D-873). These engineering assumptions require owner review.

W02 (#42) and W03 (#43) were open draft prerequisites. Review W05 against W03 and repeat the affected checks on the accepted integration base before enabling exposure. Roll back by reverting the implementation commit. Grid values remain in the existing line records and the original editor preserves those values when saving. No data migration is required.
