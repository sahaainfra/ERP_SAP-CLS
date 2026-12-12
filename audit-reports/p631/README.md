# P631 Invoice Management Hub

The QS opens `/bill/invoice-hub` through the billing menu or a direct link. The route requires `bill.invoice_hub.view` and `ff.bill.p2206`. Baseline `334c568f` and implementation `abca73bb` use the same synthetic subcontractor fixture.

| Chromium viewport | Baseline | Result | Functional checks |
|---|---|---|---|
| Desktop 1280 × 800 | [Before](baseline/desktop.png) | [After](result/desktop.png) | Pass |
| Tablet 768 × 1024 | [Before](baseline/tablet.png) | [After](result/tablet.png) | Pass |
| Phone 360 × 740 | [Before](baseline/mobile.png) | [After](result/mobile.png) | Pass |

## Acceptance

- QS sees one ₹51,600 subcontractor bill handed to payables and zero open items. The two vendor invoices in the same company stay outside the QS view. FINEX can open the blocked vendor invoice filter.
- Kind and Stage start at All. A type tile and stage button filter the rows. Opening the source bill and returning with Back restores both selections. A malformed stage links to the invalid control. Clearing the filters restores the original results.
- A failed filtered read keeps the controls and replaces stale figures with a retry action. Retry shows the empty state for blocked subcontractor bills. Stage buttons expose selection and the route passed the 44 px, overflow and scoped axe checks.
- The subcontractor account (SUBCO) is denied the menu entry and direct link. Disabling the flag for the fixture company hides the QS entry and shows the disabled route.
- The hub reads `GET /api/v1/bill/invoice-hub`. Source pages own invoice edits, drafts, approvals, and documents. The service considers up to 300 records per kind and returns up to 100 rows ordered by age. When the row count is below the reported total, the hub identifies the displayed subset.

The 22 billing API tests and seven measurement-book checks cover approved BOQ items, location references, certified quantities, previous and cumulative amounts, deductions, tax, retention, invoice stages, ageing and role scope. The six desktop and mobile regression scenarios for client bills, certification and vendor invoices passed. The production build, typecheck, scoped lint and declaration check for 5,332 routes passed.

Run the P631 scenarios with `npm run build` and `npx playwright test -c playwright.ctr.config.js bill-hub-p631`. Set `PW_EXE` for an installed Chromium.

The shared prompt contract, M-BILL contract, execution guide and approved reference pair were unavailable in the checkout and attachments. The P631 brief, UI V3 form standard, billing discovery 22.06 and P626–P630 handover guided the review.

**CLS visual approval recorded on 12 December 2026.** The requester approved all three P631 layouts for desktop, tablet and phone.
