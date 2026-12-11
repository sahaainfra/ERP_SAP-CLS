# P564 Contractor Safety Scorecard

The W09 / M-HSE overview at `/hse/contractor-scores` was captured at baseline `c2d89abc841dd8e69d1891df66b718ee7b15c66a`. The before and after captures use HSEE, the company rollout `ff.hse.p1904`, and the same November 2026 contractor fixtures.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The original page showed a monthly company table and CSV button. Its period input disappeared while loading and on read errors, and a view-only construction manager could see the export button. The updated overview keeps the period control available during recovery, places contractor scores first, and uses the same server rows for its 0–100 meters, band badges and exact-value table. The native meter exposes the contractor name, score and bounds to assistive technology. The grid collapses to one column on phones. The server supplies the date it uses to evaluate induction and PPE validity, the earlier of month end and today in India.

The scoring service retains its weights, rounding, band thresholds, ordering and company scope. The score is 30% of induction coverage plus 20% of PPE compliance plus 50 points, less the configured deductions for monthly violations and incidents, capped to 0–100. Approved penalties remain a separate rupee amount. The published score job uses the same calculation. The overview uses the existing monthly filter. The baseline exposes no project picker, per-contractor drilldown, publish action or Excel, PDF or print operation.

HSEE can view and export. CM can view and CSUP is denied. The CSV uses the resolved reporting period, the existing nine columns, UTF-8 BOM, filename and export audit. A download error leaves the month and table available for retry. Person names and individual incident evidence are outside the scorecard and CSV contracts.

The named prompt contract, standalone module contract and execution guide were unavailable in the checkout. The work used the repository UI v3 overview standard, shared CardGrid and Card, and part 19.04 discovery and completion records. Visual approval of P564 is pending for desktop, tablet and phone.

Implementation commit `a765097d06df0deef84eacdf56474bc8ae9f27ea` passed the production build, typecheck, changed-file ESLint and whitespace checks. All 36 HSE service tests passed across safety, incidents, permits, camp and ESG. All 15 Chromium cases passed across the three viewport sizes above, including both scorecard scenarios on each device. For November, STEEL scored 65 (C) and CIVIL 70 (B) in the cards, detail rows and CSV. Switching to October moved STEEL to 70 (B). Additional checks covered a measured zero, empty results, role and flag restrictions, month and export retry, keyboard focus, export touch target and horizontal overflow. The remaining checkpoint is owner review of the three updated captures.
