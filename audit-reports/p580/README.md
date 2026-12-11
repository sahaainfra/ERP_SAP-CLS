# P580 · Camp Welfare Inspections

Route `/hse/camp-inspections` uses the CLS list report. The acceptance fixture has one active North camp, one passing drinking-water inspection, and an HSE engineer (HSEE). The engineer opens the route with `hse.camp_inspection.view` and the company flag `ff.hse.p1907` enabled. An engineer also needs permission to record inspections and view the camp to submit a result.

The baseline is `f5a85140d31ef3c0a68b4275048a6b651d6addb7`. The implementation is `6e1a855b60be4c2c951e037ef8c37b3f06e4d2e3`.

| Scenario | Expected result |
| --- | --- |
| Compliance | The engineer sees one of nine areas inspected and one matching history row. A failed compliance request offers a retry. |
| Failed inspection | After the server records a failed inspection and the response is lost, the engineer can retry with the findings intact. The register contains one inspection linked to the corrective observation. The service checks the HIGH severity, UNSAFE_CONDITION classification, and inspected event. |
| Permissions | The site supervisor (WSUP) can read the register. Only camps where the engineer can record are offered for submission. The register count and compliance both respect project scope. GUARD and a company with the flag disabled cannot open the route from its menu or direct link. |
| Navigation | A query with a search term, PASS filter, ascending inspection date and page 2 selects 26 matching rows from 27. Back restores page 2. Desktop supports named views. The phone filter sheet receives keyboard focus and closes with Escape. |
| Outputs | The route has no registered export, bulk operation or individual record page. A failed inspection continues to use the existing observation and audit workflow. |

## Evidence

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet · 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone · 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The supplied brief, W09 handover and W03 CLS list floorplan guided acceptance. The separate prompt contract, module contract and execution guide were unavailable in the checkout. Visual approval is pending owner review of these captures.

## Verification

All three baseline captures passed. All 15 post-change browser cases passed, including nine on the exact inspection route and six camp and ESG regression cases. All 14 camp and ESG service tests passed, including the two-project permission test. The production build, TypeScript, targeted ESLint and diff checks passed.
