# W11 finance, payroll and statutory workflows

W11 is stacked on W10 review head `c77fe1b41b62921a6092be656afb47523d113762`. The implementation diff is `git diff c77fe1b..bfd38c8`.

W11 connects an approved subcontractor bill to its accounts payable document. Finance records the assigned AP number on the billing source within the payable creation transaction. Another delivery uses the existing AP document and can restore a missing historical reference. A conflicting reference raises an error.

| Reproduced on W10 | Verified control |
| --- | --- |
| Finance created APB/000001 while the approved source still reported NOT_POSTED and a null reference. | The source shows POSTED with the AP document number. Gross, TDS and net agree with the approved bill in paise. A repeat delivery keeps one AP bill and preserves the source version. |
| A payable created before this change could already have a missing source reference. | The regression clears the link on an existing fixture, replays its approved event and verifies that the original payable is linked again. Historical records are repaired when their handoff is replayed. |

## Accounting controls

- **Bills and payments.** The shared W10/W11 fixture compares ₹48,000 gross and ₹960 TDS to the AP record and reconciles the net after deductions. Separate payment fixtures enforce different preparer, approver and releaser roles, reject duplicate payments and exercise returned payments. Client invoice and receipt fixtures cover receivable allocation and ageing.
- **Journals and reporting.** Posting tests reconcile debits and credits, repeat events, reversal and the period lock. Close and project P&L tests exercise frozen inputs, financial statements and the effect of closing and reopening a period.
- **Payroll and statutory configuration.** The attendance fixture moves employees from open to locked payroll inputs. Payroll tests cover maker-checker approval, holds, allocation in paise, bank settlement, payslips and statutory files. GST fixtures cover invoice generation and matching with GSTR-2B. These checks use seeded rates and test integrations. The Andhra Pradesh and Telangana golden fixture records payroll-owner review as pending.

## Roles and devices

| Fixture and role | Desktop | Touch phone |
| --- | --- | --- |
| Payable reference on approved bill, QS | [Desktop](screens/link-desktop.png) | [Phone](screens/link-mobile.png) |
| Payment proposal, finance executive | [Desktop](screens/payment-desktop.png) | [Phone](screens/payment-mobile.png) |
| GST invoice register, accounts manager | [Desktop](screens/gst-desktop.png) | [Phone](screens/gst-mobile.png) |
| Financial statements, CFO | [Desktop](screens/statements-desktop.png) | [Phone](screens/statements-mobile.png) |
| Statutory calendar, payroll | [Desktop](screens/statutory-desktop.png) | [Phone](screens/statutory-mobile.png) |

See [check results](checks.txt) and [baseline fixture IDs](fixtures.txt). Desktop and phone-sized Chromium ran against isolated synthetic companies. Finance and payroll suites use independent fixtures, except for the linked bill-to-AP and attendance-to-readiness assertions.

## Review and rollback

W04 and W07 are in the accepted main base. Integrate W10 first, then review W11 with Finance and Payroll before exposure. Reverting the W11 implementation restores the earlier consumer behavior. Retain recorded payables, journal entries, approvals and source references. The separate prompt contract, Prompt Index, execution guide and account handover template were unavailable. This handover uses the existing finance and payroll audit, route definitions and prior wave format.
