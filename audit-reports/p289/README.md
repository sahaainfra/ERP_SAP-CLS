# P289 Estimate

The registered route is `/est/estimate`, permission `est.estimate.view`, menu: hidden (opened from the list), flag `ff.est.p0901`. Floorplan Form. Source `src/client/modules/est/EstimatePage.jsx`.

Roles: The estimator prices the items, indirects and risks and sends the version for approval.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p289-before-1280.png) | [After](p289-after-1280.png) |
| Tablet 768 × 1024 | [Before](p289-before-768.png) | [After](p289-after-768.png) |
| Phone 360 × 740 | [Before](p289-before-360.png) | [After](p289-after-360.png) |

Baseline at `dd283dda` as EST. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; the grid sent unchecked, the server’s refusals listed as raw keys (`items.0.qty`); sending and a new version with no question; withdraw, cancel and amend in `window.prompt`; approvals and audit times in UTC; buttons could be pressed twice; the tender link whatever the right.

## Hooks and services traced

- `GET /est/estimates/:id`, `PUT /est/estimates/:id/items`, `POST /est/estimates/:id/{submit,withdraw,cancel,amend,versions,reprice}`.
- `GET /est/estimates/:id/history`.

## Changes (no role or business effect)

- The tab in the address; `checkItems` (section, number once, description, unit, quantity and cost rate from 0, the analysis chosen, markup) in a summary (`est-error`) naming the item and field, linked to the cell; the server’s refusals worded the same way; values kept.
- Sending (with the selling total) and a new version ask first; withdraw, cancel and amend ask their reason on the page; one action at a time; approvals, audit and versions in India time; read time; the tender link by right.

## Acceptance checks (`e2e/bd-award-pages.spec.js`, FR-129)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the list | EST | on | Not in the menu; selling and cost equal to the server’s | Pass |
| Tab in the address | EST | on | Sections kept on reload | Pass |
| Grid checked first | EST | on | No description, a number twice, a negative quantity: listed by item; link focuses the cell; kept; nothing sent; then saved once | Pass |
| Send asks | EST | on | Dismissed: nothing sent; accepted: SUBMITTED | Pass |
| Reason on the page | EST | on | Short reason refused; then withdrawn; approvals in India time | Pass |
| Masked role | QS | on | No cost, no send | Pass |
| Restricted role | EMP | on | No access | Pass |
| Three sizes | EST | on | No overflow, 44 px, no axe | Pass |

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
