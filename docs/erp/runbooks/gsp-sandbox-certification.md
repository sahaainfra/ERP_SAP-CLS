# Runbook: certifying e-invoice and e-way bill with a GSP sandbox (PACK-65, D-744)

The ERP talks to the Invoice Registration Portal (IRP) and the e-way bill system only through a GST Suvidha Provider (GSP) connector of the integration hub (`src/server/modules/fin/gsp.js`, part 23.07):
- **`sandbox`:** the portal played inside the ERP, for set-up, training and tests. Nothing leaves the ERP.
- **`gsp_http`:** the GSP's JSON API. It can also use the portal's encrypted session (D-731).

Production mode stays off until the steps below are done with a contracted GSP. No government portal is called by the ERP's tests. Every step here is done by the company with its own GSP credentials, and is recorded in the cut-over log.

Sources:
- the NIC e-invoice sandbox (`einv-apisandbox.nic.in`, its "On Boarding" section and the test summary report format);
- the e-way bill API documentation of NIC;
- the GSP's own onboarding guide.

The sandbox and production credentials are different. Documents reported in the sandbox never reach the live IRP.

## 1. Before the sandbox
| # | Check | Who | Evidence |
|---|---|---|---|
| 1.1 | A GSP is contracted, with a data-processing clause (the GSP sees the invoice data) and its service levels | CFO | Contract reference in the cut-over log |
| 1.2 | The company's GSTINs are registered with the GSP. A direct-API option exists only for large taxpayers; it is not used. | ACCMGR | GSP portal screenshot |
| 1.3 | An API user is created on the e-invoice portal for each GSTIN, with the GSP chosen. A GSP already used for e-way bills keeps its credentials. | ACCMGR | Portal confirmation |
| 1.4 | The sandbox client id, client secret and user credentials are put in the connector's secrets (vault), never in a file or a message | ITADM | Connector page shows "configured" |
| 1.5 | The connector is a `gsp_http` connector with the GSP's sandbox base URL and paths, approved by the CFO (01.08) | ITADM, CFO | Connector approval in the audit log |

## 2. Cases to run against the GSP sandbox
Run each case from the ERP (Billing → the document → e-invoice / e-way bill) on the sandbox connector. Keep the request reference and the portal's answer from the hub log.

| # | Operation (`gsp.js`) | Case | Expected answer |
|---|---|---|---|
| 2.1 | `searchGstin` | an active GSTIN; a cancelled one; a malformed one | Status and state code; "inactive"; error 3028 |
| 2.2 | `generateIrn` | B2B invoice within a state (CGST + SGST) | IRN (64 hex = SHA-256 of GSTIN, year, type, number), acknowledgement number and date, signed invoice and signed QR |
| 2.3 | `generateIrn` | inter-state B2B invoice (IGST); a credit note (CRN); a debit note (DBN) | As 2.2 |
| 2.4 | `generateIrn` | the same document number again | Duplicate IRN error (2150) with the earlier IRN |
| 2.5 | `generateIrn` | totals that do not add up; a wrong place of supply; a document dated after today | Validation errors naming the field |
| 2.6 | `generateIrn` | a document older than the reporting window, for a taxpayer to whom the window applies | Error 2283 |
| 2.7 | `cancelIrn` | within 24 hours; after 24 hours | Cancelled; refused |
| 2.8 | `generateEwb` (with the IRN, and standalone) | goods with a vehicle; distance for validity | E-way bill number and validity (one day for each 200 km, or as the rules then in force say) |
| 2.9 | `updatePartB`, `extendEwb`, `cancelEwb` | change of vehicle; extension near expiry; cancellation within 24 hours | As per the e-way bill API |
| 2.10 | encrypted session (D-731) | log in, token expiry and renewal, a call after the token expired | New token; no failed document |
| 2.11 | resilience | the GSP down or slow (the hub's breaker and retries) | No duplicate IRN; the document stays "pending" and is retried |
| 2.12 | the signed QR | read by the ERP and by the government's verification app | The same IRN and totals |

## 3. Certification and production
| # | Step | Who | Evidence |
|---|---|---|---|
| 3.1 | Fill the test summary report in the sandbox's format, with the cases of section 2 | ACCMGR | The report |
| 3.2 | The GSP (or the company, as the GSP's process says) sends it to NIC (`einv.api@gov.in` for e-invoice) and receives the production API access | GSP | NIC's mail |
| 3.3 | A second connector is made for production: production base URL and credentials in the vault, approved by the CFO. The sandbox connector stays for training. | ITADM, CFO | Approval in the audit log |
| 3.4 | First live documents: one intra-state and one inter-state invoice, checked on the e-invoice portal and the QR verification app | ACCMGR | Screenshots |
| 3.5 | Only then is the production mode of 23.07 switched on for the company, and D-744 closed with the evidence | CFO | DEFECTS update |

## 4. Rules that change
GST rates, the reporting window, e-way bill validity and the schema version (1.1 today) change by notification. The rate tables are dated with their citations (`docs/erp/statutory/CITATIONS.md`, PACK-65). Re-run section 2 when the GSP or NIC announces a schema or API version change.
