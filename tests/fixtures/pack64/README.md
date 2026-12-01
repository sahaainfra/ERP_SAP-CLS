# PACK-64 mock migration: a sample company

These are synthetic extracts of a made-up construction company, closing on 31-03-2026. They are written the way a Tally or Excel extract
comes: legacy codes, Indian amounts with commas, dd-mm-yyyy dates. There is no real company, person or account here.

| File | Kind | Legacy controls (what the legacy reports say) |
|---|---|---|
| `opening-tb.csv` | OPENING_TB | debit = credit = 78,16,000.00 |
| `ap-open-items.csv` | AP_OPEN_ITEMS (Tally ledger names, legacy vendor codes) | 3 bills, outstanding 10,26,000.00; ageing on 31-03-2026: 0-30 4,36,000.00, 31-60 5,90,000.00 |
| `ar-open-items.csv` | AR_OPEN_ITEMS | 2 invoices, outstanding 20,96,000.00, all 0-30 |
| `advances.csv` | ADVANCES | given 3,00,000.00 (ledger 160001), received 12,00,000.00 (ledger 230006) |
| `retentions.csv` | RETENTIONS | held 1,50,000.00 (ledger 230005), with the client 4,20,000.00 (ledger 140002) |
| `boq-executed.csv` | BOQ_EXECUTED | value 82,63,250.00 |
| `ra-bills.csv` | RA_BILLS_TO_DATE | gross 74,00,000.00, net 61,80,000.00, received 38,50,000.00 |

The figures tie across the files:
- The trial balance carries the outstanding of every sub-ledger on its control account.
- The retention and advance recovered in the RA bills equal the client retention and the client advance recovered.
- The RA bills to date stay within the BOQ executed to date, leaving 8,63,250.00 unbilled.
