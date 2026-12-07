# P283 Bid Submission

The registered route is `/bd/submission`, permission `bd.submission.view`, menu: hidden (opened from the tender), flag `ff.bd.p0803`. Floorplan Form. Source `src/client/modules/bd/SubmissionPage.jsx`.

Roles: The estimation manager prepares the bid (checklist, price, credentials), sends it for approval and records the upload on the portal.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p283-before-1280.png) | [After](p283-after-1280.png) |
| Tablet 768 × 1024 | [Before](p283-before-768.png) | [After](p283-after-768.png) |
| Phone 360 × 740 | [Before](p283-before-360.png) | [After](p283-after-360.png) |

Baseline at `dd283dda` as EST. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the price and the upload sent unchecked; sending and taking a credential out with no question; withdraw and amend in `window.prompt`; checklist ticks could overlap; the EMD request, results and tender links whatever the right; the security ticks said by symbol alone.

## Hooks and services traced

- `GET /bd/tenders/:id/submission`, `POST /bd/submissions`, `PATCH /bd/submissions/:id`, `POST /bd/submissions/:id/{submit,withdraw,amend,record}`.
- `POST /bd/tenders/:id/credentials`, `DELETE` of a link.

## Changes (no role or business effect)

- `checkBidPrice` (amounts from 0, a bid other than the estimate says why in 10) and `checkUpload` (not after the deadline nor in the future, the acknowledgement) in a summary (`sub-error`) linked to each field; values kept.
- Sending (with the bid and the checklist) and taking a credential out ask first; withdraw and amend ask their reason on the page; one action at a time; the security ticks said in words for screen readers; links by right; India time.

## Acceptance checks (`e2e/bd-award-pages.spec.js`, FR-123)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the tender | EST | on | Not in the menu; checklist equal to the server’s | Pass |
| Price checked first | EST | on | A bid below the estimate without a reason: listed; link focuses; kept; nothing sent; then saved once | Pass |
| Send asks | EST | on | Dismissed: nothing sent; accepted: the server’s refusal (security not in place) said; still DRAFT | Pass |
| Read-only role | BD | on | Recorded submission, no send, fields disabled | Pass |
| Restricted role | EMP | on | No access | Pass |
| Three sizes | BD | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariants (all through the server’s own routes, rules unchanged): maker and checker kept apart (an EMD approved by a colleague, accounts and finance; a bid and an award by a colleague and the director); own rights only (links and actions shown by permission; read-only roles see no actions; cost masked for the quantity surveyor); totals equal to the server’s (amounts, ageing, ranks, the estimate’s cost and selling); the trace tender → estimate → submission → results → award with rates, quantities, GST and versions as the server keeps them; estimate formulas, revisions, units and rounding computed by the server only (`e2e/estimate.spec.js` and `e2e/award.spec.js` pass); India time.

Other checks (same run for P281–P290):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (up to date), route and navigation checks, flag catalogue, i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held; Telugu now present for the texts of these pages), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `awdSeed`) and the secret scan pass;
- unit tests `tests/bd-cls-award-checks.test.js` (EMD, instrument, refund, bid price, upload, results, round, outcome and estimate header and item checks) with the tender and award tests: 18 passed;
- E2E `bd-award-pages` (FR-121 to FR-130): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `bd-award-pages`, `bd-tender-pages`, `award`, `estimate`, `tender`, `bd`, `mto` and `i18n`: 34 passed, 0 failed, 20 skipped (page specs on mobile, by design);
- the visual baselines of the ten routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seed: `e2e/bd-seed.js` `awdSeed` (on top of `tdrSeed`: accounts, finance and quantity-surveyor users; an EMD and a fee issued on the tender in Bid, a fee approved and a draft EMD on another; a submission recorded; opening results of three bidders; a negotiation round; a draft award; an estimate with three priced items and an empty one).
- Regression specs updated for the questions now asked: `e2e/award.spec.js` and `e2e/estimate.spec.js` (sending accepted).

Commit: `3f4f26b3`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P291 onwards.
