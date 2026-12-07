# P275 Tender

The registered route is `/bd/tender`, permission `bd.tender.view`, menu: hidden (opened from Tenders), flag `ff.bd.p0802`. Floorplan Form. Source `src/client/modules/bd/TenderPage.jsx`.

Roles: A business development executive keeps a tender up to date, sends it for registration, marks it ready and follows it to submission.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p275-before-1280.png) | [After](p275-after-1280.png) |
| Tablet 768 × 1024 | [Before](p275-before-768.png) | [After](p275-after-768.png) |
| Phone 360 × 740 | [Before](p275-before-360.png) | [After](p275-after-360.png) |

Baseline at `a2768fe0` as BD. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; the form sent unchecked; sending, ready and delete with no or a browser question; withdraw, unready and cancel asked their reason in `window.prompt`; a missing bid capacity shown as ₹ 0; EMD, submission, results and award buttons whatever the right; `Link` dropped the class and test id of the decision link.

## Hooks and services traced

- `GET/PUT /bd/tenders/:id`, `POST …/submit`, `…/ready`, `…/unready`, `…/withdraw`, `…/cancel`, `…/amend`.
- `PUT /bd/tenders/:id/capacity`.
- the tab parts (`TenderParts`: eligibility, documents, addenda, queries, team tasks).

## Changes (no role or business effect)

- The tab is in the address; `checkTender` (authority, name of 5, amounts from 0, months 1–240, the date order publish ≤ pre-bid ≤ submission ≤ opening; sending, the reference, submission date and cost; amending, the reason) in a summary (`td-error`) linked to each field; values kept.
- Sending and ready ask first; withdraw, unready and cancel ask their reason on the page (`td-reason`); one action at a time across the page and its tabs.
- “Read on … at …” in India time; capacity checked (`checkCapacity`) and “—” when unknown; navigation buttons by right; the decision link and the evaluate button 44 px.

## Acceptance checks (`e2e/bd-tender-pages.spec.js`, FR-115)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Tenders | BD | on | Not in the menu; the draft opens; “Read on” in India time | Pass |
| Summary first | BD | on | Short name, months 0, pre-bid before publishing: listed; link focuses; values kept; nothing sent | Pass |
| Sending needs more | BD | on | Reference, deadline and cost asked before registration; nothing sent | Pass |
| Send asks | BD | on | Dismissed: nothing sent; accepted: save and send, SUBMITTED | Pass |
| Reason on the page | BD | on | Withdraw with a short reason refused; with one, one POST, withdrawn | Pass |
| Tab in the address | BD | on | Approvals kept on reload; times in India time | Pass |
| Capacity and ready | EST | on | Negative turnover said, nothing sent; ready asked; accepted: one POST, the server’s refusal said | Pass |
| Read-only role | COMMGR | on | No edit buttons | Pass |
| Restricted role | EMP | on | No access | Pass |
| Three sizes | BD | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server’s own routes, rules unchanged): maker and checker kept apart (a tender is registered by a colleague of the estimation team; a decision approved by a colleague and the director); own rights only (links and actions shown by permission; read-only roles see no actions); totals equal to the server’s (counts, stage totals, the decision score); versions (each change sends the version it read); the trace opportunity → tender → bid decision → submission → award (`e2e/tender.spec.js` and `e2e/award.spec.js` run unchanged); India time.

Other checks (same run for P271–P280):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (up to date), route and navigation checks, flag catalogue, i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held; Telugu now present for the texts of these pages), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `tdrSeed`) and the secret scan pass;
- unit tests `tests/bd-cls-checks.test.js` and `tests/bd-cls-tender-checks.test.js` (tender, capacity, decision, contact and credential checks, the month address): 7 passed;
- E2E `bd-tender-pages` (FR-111 to FR-120): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `bd-tender-pages`, `bd-pages`, `bd`, `tender`, `award` and `i18n`: 30 passed, 0 failed, 20 skipped (page specs on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/bd-seed.js` `tdrSeed` (on top of `bdSeed`: a second estimation manager; a tender in Bid with an approved decision, one registered with a draft decision of 74, one sent for registration, one draft; a credential in force linked to the first, one expired; two contacts on the client).
- Regression spec updated for the questions now asked: `e2e/tender.spec.js` (sending and ready accepted).

Commit: `a70b7c98`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P281 onwards.
