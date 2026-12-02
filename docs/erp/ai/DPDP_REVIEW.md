# DPDP review note: AI features (PACK-63)

| | |
|---|---|
| Scope | The AI gateway (28.01), the assistant and copilots (28.02), document intelligence (28.04), photo analysis (28.05), forecasts (28.03) |
| Law | Digital Personal Data Protection Act, 2023 (Act 22 of 2023), and the DPDP Rules, 2025 (notified November 2025, most obligations phased in over 18 months) |
| Prepared | 2026-12-01, by engineering, from the code at the commit of PACK-63 |
| Status | **Engineering review, not legal advice.** The company's counsel and data protection contact must confirm it before any AI feature goes live (D-945). |

## 1. Personal data the AI features could touch

| Feature | Personal data around it | What reaches a model |
|---|---|---|
| Assistant and copilots (28.02) | Project data rarely holds personal data. Worker and payroll data sits in HR and payroll, which the copilots do not read. A person can type personal data into a question or a brief. | Only governed aggregates read as the person (metrics, project status, stock, variance, purchase orders). With PACK-63, restricted and contact values are withheld from the finished prompt, the person's own words included (§3). |
| Drafting (28.02) | The brief may name people. | Names are kept: a letter needs them. Restricted and contact values are withheld. The draft is stored in the ERP and seen only by its owner. |
| Document intelligence (28.04) | Vendor invoices (business data; a proprietor's PAN is in their GSTIN), certificates, letters | **Nothing.** Text is read in the ERP (pdfjs, local OCR) and suggestions come from rules in the ERP. No model is called. |
| Photo analysis (28.05) | Faces and bodies of workers in site photographs | Nothing with the built-in detector. With a connected detector, the photograph is sent to it. With PACK-63 that call is governed: opt-in, outside-model rule, kill switch, AI log (D-944). Faces are blurred in the copy people see, and no one is identified (BR-01). |
| Forecasts (28.03) | Aggregates of projects and stores | Nothing: the statistics run in the ERP. |

## 2. Lawful basis and notice (sections 4 to 7)

- **Basis:** the AI features process data the company already processes for running its projects and employing its people. For employees that is a legitimate use for the purpose of employment (section 7(i)). For vendors' business data it is the contract.
- **Model output:** no new purpose is created, and the model output is never used to decide about a person. Every AI answer is labelled "AI-generated — verify". Every document suggestion needs a person's review (28.04 BR-01). Photograph suggestions need a person's confirmation (28.05 T-01).
- **Notice and opt-in:** PACK-63 adds a **company opt-in**. Nothing is sent to any model until a director or the system administrator opts the company in. They accept the AI data notice of the recorded version (`dpdp-ai/1`), and who, when and which version are kept and audited.
- **Owner action:** the company should add one paragraph on AI assistance to its employee and vendor privacy notices: which features, what is withheld, and that no automated decision is made.

## 3. Data minimisation (section 6(1): only the data needed)

Restricted data is withheld from every model, whether outside the company or in-house (`src/server/modules/ai/classification.js`, ADR-817). There are two layers:

1. **By key:** context fields named for pay (salary, wages, CTC, gross and net pay, earnings, deductions, payslip), bank (bank, IFSC, account number), identity (PAN, Aadhaar, UAN, ESIC number), date of birth and health are dropped before the prompt is built.
2. **By value, in the finished prompt:** these are replaced by `[CLASS withheld]`:
   - Aadhaar numbers (12 digits starting 2–9, with a valid Verhoeff check digit, so amounts are not mistaken for them);
   - PAN, IFSC and bank account numbers;
   - salary amounts;
   - phone numbers and e-mail addresses.

The AI log records which classes were withheld and how often, but never the values. Evidence: `tests/ai-pack63.test.js` (an Aadhaar number, a PAN and a phone number typed into a brief never reach the model or the hub log) and `docs/erp/ai/EVAL_REPORT.md` (PRIVACY case).

**Limits:**
- Free-text names, addresses and descriptions of people are not detected. They reach the model when a person types them.
- The withheld list is a fixed rule in code, not a company setting. A stricter rule is a code change.

## 4. Processors and transfer outside India (sections 8(2) and 16)

- **Models outside the company:** Anthropic and Azure OpenAI are data processors. With PACK-63 they are refused unless the company explicitly allows models outside the company (`allow_external`, audited). A provider the company runs itself can be named as in-house.
- **Before allowing an outside model, the company must:**
  - sign a processing contract with the provider: no training on the company's data, retention, deletion, breach notice;
  - choose the region. For example, Azure OpenAI in an Indian region, if the company wants the data to stay in India. Section 16 allows transfer except to countries the Government restricts by notification, and none was in force at the time of writing; counsel to confirm.
- **Network:** the integration hub sends the call with the key from the vault, and nothing else leaves.

## 5. Security, retention, erasure and breach (section 8)

| Obligation | How it is met |
|---|---|
| Reasonable security safeguards (8(5)) | Keys are in the vault. Calls go through the hub, with rate limits, breaker and timeout. The prompt is fenced against instructions inside data. Tools are read-only or draft-only. |
| Audit | Every call, refusal and error is in `ai_logs`: user, feature, version, references to the data, redacted prompt and answer, tokens, cost, outcome. The log is readable by the auditor and exported without the prompts. |
| Retention (8(7)) | The AI log is kept per company (default 180 days) and purged daily. |
| Stopping processing | The kill switch stops every call at once. Opting out has the same effect. |
| Breach | A personal-data breach through an AI provider follows the company's breach procedure: notice to the Board and to the people affected under the DPDP Rules. The AI log shows what was sent and when. |

## 6. Rights of the people (sections 11 to 13)

- **Access:** the AI log is indexed by user, so a person's requests can be listed for an access request.
- **Erasure:** the log is purged at retention. An earlier erasure of one person's entries is a manual database task today. It is listed for the owner (D-945), not built.

## 7. Children and significant data fiduciary

- **Children:** the ERP is for employees and business partners, and does not process children's data knowingly. Workers under 18 cannot be engaged on hazardous construction work, and the labour modules check age.
- **Significant data fiduciary:** whether the company is notified as one, which would require a data protection impact assessment and an audit, is for counsel.

## 8. Findings and actions

| # | Finding | Action | Owner |
|---|---|---|---|
| 1 | No company-level consent to AI existed; enablement per feature only | Opt-in with notice version (PACK-63) | Done |
| 2 | Restricted values in free text reached the model; only the log was redacted | Withheld from the prompt (PACK-63) | Done |
| 3 | A connected photo detector bypassed the kill switch and the AI log | Governed (PACK-63, D-944) | Done |
| 4 | Outside models were allowed by default | Refused unless allowed (PACK-63) | Done |
| 5 | Privacy notice paragraph on AI; processing contract and region with any outside provider; counsel review of this note; erasure of one person's AI log entries on request; evaluation against the real provider | Before go-live | Company (D-945) |
