# W07 procurement and stores

Local branch `w07/procurement-stores` follows the W06 review candidate `725ffc99`. Compare `git diff 725ffc99 0f847462` for the scoped test change. The integration test now creates a gate entry for the awarded PO, submits it as the guard, unloads it as the storekeeper and creates the goods receipt from that entry. Only the test fixture uses synthetic records.

| Baseline | Verified handoff |
|---|---|
| The earlier test started from an approved requisition, ordered from the comparative statement and created a receipt directly against the PO. It asserted invoice matching but omitted the gate, stock balance and commitment consumption. | After gate entry, unloading, GRN approval and asynchronous posting, the cement PO line has 600 bags ordered, 600 received, 600 accepted and zero open. The store holds 600 bags. The receipt consumes the 23,400,000-paise commitment in full before invoice matching. |
| Checking immediately after approval observed zero received on the PO line. | Waiting for the existing event and job handlers produced the posted balance. The invoice then matched the PO and GRN to the paisa. |

The module catalogue identifies M15 and M16. The MR consolidation, issue and transfer tests use separate fixtures. They exercise MR-to-PR line traceability, acknowledged issue against work authorisation, and conservation of stock through transfer dispatch and receipt. The audit does not establish one uninterrupted MR-to-transfer transaction.

## Verification

The isolated run passed 220 module and thread checks. The final purchase-order file also passed all five tests after the commitment assertion was added. Across both waves Chromium passed 24 role/device checks (desktop 1280 × 800 and mobile 360 × 740). See [check results](checks.txt) and [baseline fixture identifiers](fixtures.txt). The production build, typecheck, route check and ESLint on changed source and tests passed. Local API fixtures used in-memory SQLite and browser data was kept under /tmp.

## Review and rollback

Accept W06 before merging W07. Review the stock and commitment reconciliation before financial integration. The production feature flags retain their reviewed settings. Revert 0f847462 to undo the W07 test change. The requested prompt contract, index and execution guide were unavailable. This handover follows the adjacent W05 example.

## Role and device evidence

| Role and route | Desktop | Mobile |
|---|---|---|
| Procurement officer, `/proc/consolidate` | [desktop](screens/proc-requests-desktop.png) | [mobile](screens/proc-requests-mobile.png) |
| Procurement officer, `/proc/rfq-new` | [desktop](screens/proc-rfq-desktop.png) | [mobile](screens/proc-rfq-mobile.png) |
| Procurement officer, `/proc/po-new` | [desktop](screens/proc-po-desktop.png) | [mobile](screens/proc-po-mobile.png) |
| Guard, `/inv/gate-entry` | [desktop](screens/inv-gate-desktop.png) | [mobile](screens/inv-gate-mobile.png) |
| Storekeeper, `/inv/grn-new` | [desktop](screens/inv-grn-desktop.png) | [mobile](screens/inv-grn-mobile.png) |
| Storekeeper, `/inv/issue-new` | [desktop](screens/inv-issue-desktop.png) | [mobile](screens/inv-issue-mobile.png) |
| Storekeeper, `/inv/transfer-new` | [desktop](screens/inv-transfer-desktop.png) | [mobile](screens/inv-transfer-mobile.png) |
