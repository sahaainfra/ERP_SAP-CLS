# QA acceptance for NCR Analysis, Pour Cards and Cube Register

GitHub main baseline `42b6ab51a404c45e3c4aac6bf9f6d985f0e9745a`. Implementation and regression tests `b39fa792ac7d04fc6201d1e5d9fecc5c3c44e230`. Chromium ran in the development identity shell against disposable companies with synthetic records.

| Page | Acceptance role and route permission | Enabled flag |
| --- | --- | --- |
| P529 · `/qa/ncr-analysis` | QCMGR · `qa.ncr.view` | `ff.qa.p1804` |
| P530 · `/qa/pour-cards` | QCMGR · `qa.pour_card.view` | `ff.qa.p1805` |
| P531 · `/qa/cubes` | QCMGR · `qa.pour_card.view` | `ff.qa.p1805` |

## Expected outcomes and evidence

**NCR Analysis.** One closed major NCR gives one total, zero open, ₹12,000 of rectification and ₹8,000 of back-charges. Opening the closed count carries the project and status into the register. Back and retry restore the chosen project. The report shows its ageing date and its tables support keyboard focus. The service includes records at both ends of the requested calendar date, excludes cancelled and other-project records, and returns zero to another company. Financial totals respect the cost permission on each record. QCMGR has the menu entry and CFO receives the permission state on a direct link. The report has no independent file export. The NCR Register provides the comparable scoped records.

**Pour Cards.** The site engineer links approved hold-point inspections and saves the pre-pour checks. QCE and CM approve the pour. Two service-test tickets reconcile to 12.5 m³ and the completed card prints as a PDF with a record-level audit event. QCMGR can read the register and export. Its direct create link checks the create permission. SE sees the authorized create action and CFO lacks route access.

**Cube Register.** The fixture traces a concrete batch and truck ticket to its pour and QR-labeled sample. A mean of 20 N/mm² from three 28-day readings fails M25 and links to an NCR. The service rejects an out-of-calibration testing machine. The NCR workflow covers rectification, signed reinspection and independent closure approval. QCMGR sees the Cube Register in the menu. CFO lacks the menu entry and is denied at the route.

**Both concrete registers.** Search shows one matching record or zero. Back restores the query after a keyboard-opened record. The phone filter sheet returns focus to its opener. The open export menu fits the viewport and its CSV action is at least 44 px tall. An interrupted CSV download can be retried. A 102-match fixture verifies five list pages, CSV sort order, selected IDs intersected with filters and the exported row count. A two-project fixture verifies that a user with view permission in both projects and export permission in one exports only the authorized project. The CSV headers, per-record PDF and audit operations retain their existing formats. The legacy CSV endpoints returned CSV for every requested format. Any future spreadsheet or register PDF needs QA-owner acceptance for its file format, columns, selection, project scope and audit count.

## Browser evidence

Screenshots cover the full page at the viewport shown. Each capture shows the list or report in the QCMGR role.

| Viewport | P529 NCR Analysis | P530 Pour Cards | P531 Cube Register |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](p529-before-1280.png) · [After](p529-after-1280.png) | [Before](p530-before-1280.png) · [After](p530-after-1280.png) | [Before](p531-before-1280.png) · [After](p531-after-1280.png) |
| Tablet 768 × 1024 | [Before](p529-before-768.png) · [After](p529-after-768.png) | [Before](p530-before-768.png) · [After](p530-after-768.png) | [Before](p531-before-768.png) · [After](p531-after-768.png) |
| Phone 360 × 740 | [Before](p529-before-360.png) · [After](p529-after-360.png) | [Before](p530-before-360.png) · [After](p530-after-360.png) | [Before](p531-before-360.png) · [After](p531-after-360.png) |

Visual approval is pending a QA-owner reference for each page and device. The named prompt contract, M-QA contract, written floorplans and execution guide were unavailable in the checkout. The supplied briefs, existing CLS report and list components, W09 evidence and module completion records guided implementation. [W09](../w09/README.md) · [NCR and CAPA](../../docs/erp/COMPLETION/18.04.md) · [Concrete control](../../docs/erp/COMPLETION/18.05.md)

## Verification

All 33 QA module service tests passed, including the mixed-project permission fixture. The six baseline browser runs and all 15 QA browser regression runs passed. Production build, TypeScript, changed-file lint, route registration and bundle budget passed. The bundle's first download was 222.4 KB gzip.

The P528 Raise NCR photo picker now uses the existing 2 px spacing token for its keyboard focus outline and offset. All four repository design-token tests passed after this fix. The repository-wide unit suite was outside this route-scoped run.

Final result for P529, P530 and P531 was **pass on desktop, tablet and phone**. All six final route workflow runs passed with the final build. The browser verified the corrected NCR count heading, the displayed pour state and the cube's parent card number, and downloaded the approved pour card PDF. Additional browser assertions are in `650d665d`.
