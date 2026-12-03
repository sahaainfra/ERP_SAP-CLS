# Cross-module threads through the public API (PACK-67, D-800)

The verifier of 30.01 (`tst/integration.js`, `tst/threads.js`) checks the hand-offs of fifteen threads on seeded records. Here the threads are driven end to end through the HTTP API instead:
- **Who acts:** the people of each step, under their roles, each approval by its approvers in the workflow inbox.
- **What is checked:** the balances (stock, receivable, bank, inventory) at each step, and that the ledger balances (debits = credits).

**Running them**
- Locally: `npm run erp:threads`.
- In CI: the job `threads` in `.github/workflows/ci.yml`. It runs on every pull request and is required by `verify`.

## The money thread
**Legend:** **DRIVEN**: through the API in the named test. **SEEDED**: data put in place, not driven. **NOT DRIVEN**: with the reason.

| Step | Status | Evidence | Balance asserted |
|---|---|---|---|
| Tender → award → baseline | SEEDED (the signed-off baseline pack of the award) | `tests/ctr-helpers.js` | — |
| Contract | DRIVEN: created from the baseline; approved by the commercial managers, the project director and the director | `tests/threads/money-thread.test.js` | Ledger balances |
| BOQ | SEEDED (the approved contract BOQ version) | same | — |
| Plan (schedule) | NOT DRIVEN: the money does not pass through the schedule; IT-01 of the verifier covers its hand-off | — | — |
| PR → RFQ → comparative statement → PO | NOT DRIVEN here: the order is seeded as approved. These steps are driven by `tests/proc-requests`, `proc-rfq`, `proc-cs` and `proc-po.test.js`, but not chained. | `tests/threads/procure-thread.test.js` | — |
| Gate entry → unloading | DRIVEN (guard, storekeeper) | `tests/threads/procure-thread.test.js` | Stock 0 until received |
| GRN → approval | DRIVEN (storekeeper, construction manager) | same | Stock +98 bags; order line received 100 / accepted 98; inventory 130001 at Rs 39,200; ledger balances |
| Issue to site | NOT DRIVEN: an issue needs an approved work authorisation and acknowledgement by OTP. It is driven by `tests/inv-issue.test.js` on its own fixture. | — | — |
| DPR | NOT DRIVEN in the chain. It is driven by `tests/site-dpr.test.js`; the DPR does not move money. | — | — |
| MB (measurement) | DRIVEN (site engineer; certified by the QS and the project manager) | `tests/threads/money-thread.test.js` | Receivable 0 |
| RA bill → approval → sent | DRIVEN (QS; QS, project manager, commercial manager) | same | 20 cum × Rs 6,000 = Rs 1,20,000; measurement marked billed; receivable 0 |
| Client certification | DRIVEN | same | Ledger balances |
| GST tax invoice → approval | DRIVEN (QS; accounts manager) | same | CGST = SGST; total = taxable + taxes; gapless number |
| AR invoice | DRIVEN (from the tax invoice's event) | same | AR invoice = invoice total; receivable 140001 = invoice total |
| Receipt → GL | DRIVEN (finance executive; posted) | same | Receivable 0; bank 150002 = amount paid; TDS receivable 170004 = Rs 2,400; AR invoice balance 0 |

## The other threads of the scope
| Thread | Status | Evidence |
|---|---|---|
| Payroll → GL | DRIVEN through the API: the payroll run posted by project, paid through a checked bank file | `tests/pay-p2405.test.js` AC-01, in `npm run erp:threads` |
| Plant fuel → project cost | DRIVEN through approval, equipment actual in the project budget ledger, site cost control, amendment and reapproval. Replaying the original event preserves the revised charge. | `tests/plant-fuel.test.js` PACK-67 thread (D-951) |
| WorkChat card → approval | DRIVEN: the approver decides from the card in the conversation through the workflow engine | `tests/msg-pack41.test.js`, in `npm run erp:threads` |

The fuel thread posts to the project budget actual-cost ledger. Site control reads the same posting for its cost report. The following query lists historical approvals for comparison with manual bookings before posting a correction.

```sql
SELECT f.company_id, f.org_project_id, f.doc_no, f.issue_at, f.cost_amount AS cost_paise
FROM plt_fuel_issues AS f
WHERE f.company_id = :company_id AND f.org_project_id = :project_id
  AND f.status = 'APPROVED' AND f.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM bud_actuals AS a
    WHERE a.company_id = f.company_id AND a.src_type = 'plant_fuel_issue'
      AND a.src_id = CAST(f.id AS TEXT) AND a.status = 'POSTED' AND a.deleted_at IS NULL
  )
ORDER BY f.issue_at, f.id;
```

## Still to drive (D-800 stays open)
- **PO steps:** PR → RFQ → CS → PO chained into the receipt.
- **Site steps:** the issue to site and the DPR chained after the receipt.
- **Front of the chain:** the tender → award → contract chain from the bid instead of the seeded baseline.
- **Plan:** the plan.
- **Other threads:** the other eleven threads of `tst/threads.js`.
