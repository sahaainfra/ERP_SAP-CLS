# P278 Bid Decision

The registered route is `/bd/bid-decision`, permission `bd.bid_decision.view`, menu: hidden (opened from Bid decisions or the tender), flag `ff.bd.p0802`. Floorplan Form. Source `src/client/modules/bd/BidDecisionPage.jsx`.

Roles: The estimation manager scores the five factors, decides bid or no-bid and sends it for the colleague’s and the director’s approval.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p278-before-1280.png) | [After](p278-after-1280.png) |
| Tablet 768 × 1024 | [Before](p278-before-768.png) | [After](p278-after-768.png) |
| Phone 360 × 740 | [Before](p278-before-360.png) | [After](p278-after-360.png) |

Baseline at `a2768fe0` as EST. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: scores and a decision against the recommendation sent unchecked; sending with no question; withdraw and cancel reasons in `window.prompt`; bid capacity ₹ 0 when unknown.

## Hooks and services traced

- `GET/PUT /bd/bid-decisions/:id`, `POST …/submit`, `…/withdraw`, `…/cancel`, `…/amend`.

## Changes (no role or business effect)

- `checkDecision` (every score 1–5; a decision other than the recommendation needs reasons of 10; amending, the reason) in a summary (`bid-error`) linked to each field; the live score equal to the server’s formula (`scoreOf`).
- Sending asks with the score and decision; withdraw and cancel ask their reason on the page (`bid-reason`); “Read on … at …” in India time; links by right.

## Acceptance checks (`e2e/bd-tender-pages.spec.js`, FR-118)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the list | EST | on | Not in the menu; score 74/100 as the server’s formula; capacity as the server’s | Pass |
| Summary first | EST | on | Missing score listed, link focuses; Bid at 40 without reasons refused with the score; values kept; nothing sent | Pass |
| Send asks | EST | on | Dismissed: nothing sent; accepted: SUBMITTED | Pass |
| Reason on the page | EST | on | Withdraw with a short reason refused; with one, withdrawn | Pass |
| Read-only role | BD | on | Approved decision, approvals in India time, no action buttons | Pass |
| Restricted role | EMP | on | No access | Pass |
| Three sizes | EST | on | No overflow, 44 px, no axe | Pass |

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
