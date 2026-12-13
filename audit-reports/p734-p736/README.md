# P734–P736 Forecasts and anomalies, extraction review and vision suggestions

Three routes (part 28), one reviewed diff:
- **P734** `/ai/forecasts` (`Forecasts` in `ai/Forecasts.jsx`, Report). Permission `ai.forecast.view`. Flag `ff.ai.p2803`. Acceptance roles:
  - the permitted users: the procurement manager (PROCMGR: rate forecast, anomalies of purchase orders, back-test) and the project controls manager (PCMGR: model approval and retirement);
  - the governance reviewers: the auditor (AUD, read only) and the director (DIR).
- **P735** `/ai/documents` (`Documents` in `ai/Documents.jsx`, Form). Permission `ai.docintel.view`. Flag `ff.ai.p2804`. Acceptance roles:
  - the permitted users: the finance executive (FINEX: vendor invoices), the document controller (DOC: letters) and the commercial manager (COMMGR: contracts);
  - the governance reviewer: the auditor (AUD, read only).
- **P736** `/ai/vision` (`Vision` in `ai/Vision.jsx`, Form). Permission `ai.vision.view`. Flag `ff.ai.p2805`. Acceptance roles:
  - the permitted users: the HSE engineer (HSEE), the quality engineer (QCE) and the project manager (PM);
  - the governance reviewer: the auditor (AUD, read only, with the performance figures).

The pages share a new `ai/aiParts.jsx`:
- `useAiAct` and `onFields` (moved out of `AiFeatures.jsx`, which now imports them: same behaviour);
- `Missing` (a record that does not exist, with a way back) and `useExport` / `ExportOutcome` (an export's progress and its outcome);
- `FormErrors`, `check`, `Tabs` (with tab panels), `summary` and `Scroll`, re-exported from the finance and BI parts;
- the 44 px layout of `masters.css` (its last rule now also names `.ai-fc`, `.ai-di` and `.ai-cv`).

The baseline is `0c96839b` (main after P731–P733). The implementation is commit `079373c0`; this report is in the commit after it. No server code changed, and no role gains or loses access.

## The fixture

`e2e/ad-fixture.js` (`adWorld`) builds one company per run. It is listed in `scripts/e2e_isolation_audit.mjs`.
- **Flags and gates:** `ff.ai.p2803`, `ff.ai.p2804`, `ff.ai.p2805` and `ff.proc.p1509`; the G1 and G2 gates. One user for each of 14 roles (the 12 above plus SYSADM, SE, CFO, HSEE and X-CLI, which are refused somewhere).
- **Forecasts:**
  - OPC cement (CEM-OPC) with 23 monthly landed rates in TS and a cement price index; river sand (SND-R) with 3 rates only (not enough history: the no-data case);
  - the model RATE_REG v1 (regression, 12 periods), back-tested by PROCMGR and approved by PCMGR, so the cement forecast is official;
  - 12 purchase orders of cement at about ₹380 a bag, one at ₹610 three days ago, and the invoice's order PO/AD/&lt;tag&gt; at ₹500 with a GRN;
  - the detection run flags two open purchase-rate anomalies.
- **Documents:** a vendor invoice (`shree-invoice.pdf`: the vendor's GSTIN, INV-2026/0458, ₹1,18,000.00 with IGST 18 %) against PO/AD/&lt;tag&gt;, and an inward letter (`rb-notice.pdf`, RB/EE/2026/442). Both are read on upload and wait for review.
- **Vision:** a DPR of the depot site with one photograph (`pier-p12-morning.png`), analysed by a local deterministic model. It finds a person, a face (blurred), no helmet (→ safety observation), slab cast (→ progress cue) and a crack (→ NCR).
- **Synthetic responses in the spec:**
  - no data: sand (not enough history), `?status=ACCEPTED` documents, `?status=FAILED` vision results;
  - limited connectivity: an aborted request, then a retry;
  - stale (409): the extraction's or vision result's version is raised in the database, as a re-read elsewhere would do.

## Results (probe, baseline → result)

`e2e/p734-probe.spec.js` checked 50 role-and-route entries at each size. On both sides 41 open the page and 9 are refused, and each role's menu is the same.

| Size | Controls under 44 px | axe violations | Sideways overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280×800 | 135 → 82 (all 82 are the shell's Home and Add to favourites, two per page) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768×1024 | 36 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360×740 | 36 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

| Probe entry | Baseline | Result |
|---|---|---|
| `forecasts` | Chart and points, no scope, units only in the axis | Scope line: subject, months recorded with dates, months ahead, as-of (IST), unit; a "Value (₹ per base unit)" header; "n of N points" with Show all |
| `forecasts-pick` | A blank card | "Choose an item and region, or a use case" |
| `anomalies` | Cards, no count | "Showing n of N flags · status · kind", a total tile, what this role may see |
| `anomalies-note-empty` (Confirm without a note) | Button disabled, nothing said | Focused summary: "Write a note of at least 5 characters: what you found." |
| `models-new-empty` | Browser bubble only | Summary of code and name (and horizon, parameters) |
| `model-reason-empty` (Retire with no reason) | Button disabled, nothing said | Focused summary at the reason |
| `model-missing` / `documents-missing` / `vision-missing` | *Something went wrong* and a correlation ID | "That … does not exist" with a way back to the list |
| `documents-accept-early` (Accept, nothing checked) | Accept disabled, nothing said | Summary: each field still to tick, and the purchase order to choose |
| `documents-reject-empty` | Button disabled, nothing said | Focused summary at the reason |
| `vision-wrong-empty` | Button disabled, nothing said | Focused summary: "Say what is wrong in at least 3 characters." |
| `vision-performance` | A table, no totals | Scope line and a total row (suggested, confirmed, wrong, precision to one decimal) |
| Refusals (P734: PM, FINEX, X-CLI; P735: PM, CFO, HSEE; P736: SE, FINEX, CFO) | 9 refused | 9 refused |

## Defects found at baseline and fixed

**P734 `/ai/forecasts`**
- There was no scope or date context. The forecast now says what it covers (months recorded, from and to, months ahead), as of when (IST) and in which unit. The points table names its unit and caption and counts what it shows.
- The anomaly list had no count or total. It now has "Showing n of N flags", the open total, and what this role may see (anomalies follow the source record's permission).
- The review form's note was checked by a disabled Confirm. It now has `noValidate`, a summary that takes the focus, and a notice ("Confirmed: …") after the review.
- **Model form:** browser checks only, and a duplicate code was a generic error. Code, name, parameters and horizon are now checked on submit; a 422 "use another code" is said at the code field and what was typed is kept.
- **Retire and amend:** the reason was checked only by a disabled button. It now gets a summary and a field message.
- **Back-test export:** no progress and no outcome. The export now appears only to who may export (`ai.forecast.export`), notes what it holds, shows "Saving…" and then "Saved the back-test: N periods as XLSX." (or the failure, `role=alert`).
- The model shows its provenance (who back-tested, who approved, when).
- A missing model was *Something went wrong* with a correlation ID.
- `NoPermission` was given the wrong props (`message`) and showed its default text. It now gets `what` and `permission`.
- Tabs had no panels. They are now a tab set with `aria-controls` and a tab panel.
- Controls were under 44 px (chart Show as table, CSV, PNG; Confirm, Dismiss, Cancel; record links).

**P735 `/ai/documents`**
- **Accept was disabled** until every field was ticked and a target chosen, and nothing said why. Accept is now always available (except while busy); on submit a summary lists each field to tick (`I checked this` or correct the value) and the target to choose, and focuses the first.
- A stale extraction (409) showed a generic error. It now offers **Reload the extraction**, keeping what was typed.
- Reject's reason was checked only by a disabled button. It now gets a summary and a field message.
- Nothing said what accept or reject did. Each now has a notice (e.g. the DRAFT bill made, with its link).
- The confirmation checkboxes had no accessible name of their own. Each is now "I checked &lt;field&gt;".
- **List:** no count, scope or total, and no export progress. It now has a scope line, an open total, a search that says a one-letter search is too short, a "No match" state when filtered, and a CSV export with its note and outcome ("Saved N extractions as CSV.").
- The record shows its provenance (model, read when, by whom confirmed).
- Missing record, `NoPermission` props, tab panels and 44 px: as for P734.

**P736 `/ai/vision`**
- Mark wrong's reason was checked only by a disabled button. It now gets a summary and a field message.
- **A description under 5 characters was dropped without a word** when confirming a suggestion. It is now checked (empty, or at least 5 characters) and said at the field; what was typed is kept.
- Errors of one suggestion showed under every suggestion. They are now tied to the suggestion that raised them.
- A stale result (409) showed a generic error. It now offers **Reload the photograph**.
- Nothing said what confirm did. Each action now has a notice (observation, progress note, NCR made, or marked wrong), and each suggestion says what confirming makes.
- **Queue and detail:** no scope line. They now say the status, the count and the site.
- **Performance:** no totals. A total row now gives suggested, confirmed, wrong and the precision.
- Missing record, tab panels and 44 px: as for P734.

## AI invariants checked

- **Scoped retrieval:** PCMGR sees no purchase-rate anomaly (no `proc.purchase_order.view`), and its review of one is 404. AUD is read only on all three pages.
- **Provenance:** forecasts name the model and its approval; extractions and vision results name the model and when it read.
- **Human confirmation:** nothing is made until a person ticks each field or confirms a suggestion. Accepting an invoice makes a DRAFT bill, not a posted one; confirming a suggestion makes a draft observation or NCR.
- **AI outside posting and approval:** no page posts, approves or pays; the model is approved by a person (PCMGR).

## Findings for the module owner (not changed here)

1. **The model approver cannot see the flags of the model.** Anomaly visibility follows the source record's permission, so PCMGR (who approves RATE_REG) sees no purchase-rate flag and cannot review one (404). The page now says what this role may see.
2. **The document queue also reads DPR photographs.** The photo uploaded with the DPR is read by document intelligence too, so the queue shows "To review 3" for two documents and one photograph.
3. **Stale tests raise the version in the database.** There is no API for a re-read of an extraction or a vision result, so the 409 path is reached by changing the version directly.
4. **The shell header in phone screenshots.** In full-page phone screenshots the fixed shell header appears in the middle of the page (a screenshot artefact of a fixed element).
5. **Shell controls under 44 px.** On desktop, the shell's Home link and Add to favourites button are under 44 px (as in P729–P733).

## Checks run

- `e2e/ai-p734.spec.js` (ctr config): **9/9**, desktop 1280×800, tablet 768×1024 and phone 360×740.
  - **P734 (PROCMGR, PCMGR, AUD; PM refused):**
    - the scope line equals the server's forecast (months, dates, next value, unit);
    - no data for sand; an aborted request, then a retry;
    - an anomaly review without a note, then a valid one (notice);
    - the model form's checks, and a duplicate code at the code field with values kept;
    - PCMGR's retire without a reason; a missing model; PCMGR sees no RATE flag;
    - the back-test XLSX export holds as many periods as the server;
    - AUD read only; PM refused with no menu entry; 44 px and no overflow.
  - **P735 (FINEX, DOC, AUD; PM refused):**
    - the scope and total equal the server; the CSV export holds the total;
    - a one-letter search; no data;
    - an untouched Accept (focus, links, nothing made); a valid accept makes a DRAFT bill;
    - a stale reject offers Reload (version raised in the database); the reject reason;
    - a missing record; AUD read only; PM refused; 44 px and no overflow.
  - **P736 (HSEE, AUD; FINEX refused):**
    - wrong without a reason; a short description kept and said;
    - a valid confirm makes the safety observation;
    - a stale result offers Reload; no data; a missing record;
    - AUD's performance totals (1 suggested, 1 confirmed, 50.0 %);
    - FINEX refused; 44 px and no overflow.
- `tests/ai-p734-scope.test.js`: **pass**. It checks the server the pages rest on:
  - **Access:** each route's roles are unchanged.
  - **Forecasts:** the next value is the first forecast point; sand is empty; a duplicate code is 422; bad fields are 400; a missing model is 404.
  - **Anomalies:** PROCMGR sees the flag and the open counts sum to the total; PCMGR's total is 0 and its review is 404; AUD and DIR see it; a short note is 400; a valid review works.
  - **Documents:** an empty list; the export's footer says 0 extractions; a missing record is 404; a short reason is 400; AUD cannot reject (403).
  - **Vision:** FAILED is empty; no performance rows; a missing record is 404; a bad status is 400; AUD cannot decide (403).
- **Existing specs** (local config, desktop and phone): ai-forecasts, ai-documents (Accept is now pressed and its summary checked, instead of expected disabled), ai-vision and ai-features, **8/8**.
- **Unit tests:** ai-*, ui-v3*, i18n* and client-route-permissions, **46/46**.
- **Ratchets:**
  - i18n coverage passes (Hindi 100 %, no namespace below its baseline, no glossary finding; `af`, `di`, `cv` and `ai` have their Telugu keys);
  - hard-coded text: 785, no growth;
  - `ui_v3_audit --check` is up to date;
  - isolation audit: 469 specs, 0 writes into company 1.
- ESLint clean; build OK.

## Visual score

Pending approval: no approved page-and-device pair is recorded for these routes. The result screenshots (`result/`) follow the CLS report and form floorplan defaults.

## Next dependency

None blocks these routes. Findings 1–3 are for the AI owner, findings 4–5 for the shell.
