# P269 Opportunity

The registered route is `/bd/opportunity`, permission `bd.opportunity.view` (BD (makes and moves its own), DIR (everything, the go-ahead above ₹10 crore and direct awards), EST and COMMGR (read all) (hidden from the menu: opened from the pipeline, the list, the dashboard or a link)), flag `ff.bd.p0801`. Floorplan Form (object page). Source `src/client/modules/bd/OpportunityPage.jsx` (with `parts.jsx`).

Roles: The opportunity: go-ahead for tendering (a review, the director above ₹10 crore), the stage and probability, competitors, interactions, files, approvals; converted to a tender; a win only from an award or an approved direct award; actions come from the server (`can.*`).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p269-before-1280.png) | [After](p269-after-1280.png) |
| Tablet 768 × 1024 | [Before](p269-before-768.png) | [After](p269-after-768.png) |
| Phone 360 × 740 | [Before](p269-before-360.png) | [After](p269-after-360.png) |

Baseline at `544b21ab` as BD on the pre-bid opportunity with the go-ahead. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; withdraw and cancel in browser prompts; asking for the go-ahead, converting, marking lost and the direct award with no question; the pipeline tab sent unchecked; actions could be pressed twice; refusals in one line; the history in UTC.

## Hooks and services traced

- `useQuery([bd, opp, id])` → `GET /bd/opportunities/:id`; `GET /bd/opportunities/:id/history`.
- `PATCH /bd/opportunities/:id`, `POST /bd/opportunities/:id/{submit,withdraw,amend,track,lose,direct-award,convert,cancel}`, `DELETE /bd/opportunities/:id`.

## Changes (no role or business effect)

- The tab in the address (`tab=`), kept on reload and Back.
- Exported `checkOpportunity`, `checkTrack` and `checkAward` (probability 0–100, award not before tender, amounts, reasons); a summary in each part (`op-form-error`, `op-track-error`, `op-lose-error`, `op-award-error`) with the server's refusals (the go-ahead a stage needs, why a probability differs); what was typed stays.
- A stage change, asking for the go-ahead, converting, marking lost, the direct award and deleting ask first; withdraw and cancel ask their reason on the page (`op-reason`); one action at a time; the version read sent with each change; "Read on …"; history in India time; links by right; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/bd-pages.spec.js`, FR-109)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Direct link only | BD | on | Not in the menu; reached from the pipeline card | Pass |
| Tab in address | BD | on | `tab=pipeline` kept on reload; moves in India time | Pass |
| Move checked | BD | on | 150 % and award before tender: listed; nothing sent; values kept | Pass |
| Stage change asks | BD | on | Dismissed: nothing; accepted: one POST, Tender expected | Pass |
| Lost asks | BD | on | Dismissed: nothing sent | Pass |
| Read only | EST | on | No action buttons | Pass |
| Restricted role | EMP | on | No access, names `bd.opportunity.view` | Pass |
| Three sizes | BD | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form and the timeline and history lines' form.

Module invariants covered by `e2e/bd-pages.spec.js` (all through the server's own routes, rules unchanged): maker and checker kept apart (a lead is qualified by a colleague, never its maker; the go-ahead by a review and the director above ₹10 crore; a case is handled by somebody else than the person it concerns); own data only (an employee sees only the cases that concern them, without the file, FR-102; the estimation manager reads the leads and opportunities without actions, FR-104, FR-109); totals equal to the server's (dashboard tiles, board totals, list counts, case rows); versions (each opportunity change and case step sends the version it read, so a change made meanwhile is refused, not overwritten); the trace lead → opportunity → tender (conversion asked first, the related records kept; the tender, estimate and award themselves are covered by `e2e/tender.spec.js` and `e2e/award.spec.js`, run unchanged; rates, GST and addenda are not on these pages); timezone (India time read stamps, timelines and histories).

Other checks (same run for P261–P270):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now present for the `bd` area: the texts of these pages and the new checks, and complete for the new `sep` texts), hard-coded text (785, unchanged), route check, E2E isolation (0 shared writers; the audit now recognises the `dscSeed` and `bdSeed` fixtures) and the secret scan pass;
- unit tests `tests/bd-cls-checks.test.js` (the lead, opportunity, move, award and interaction checks and the address filters): 4 passed;
- E2E `bd-pages` (FR-101 to FR-110): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `bd-pages`, `bd` (business development end to end, Hindi), `tender`, `award`, `exit` (the disciplinary case end to end), `ex-pages` (P251–P260, which share `hr-pages.css`) and `i18n`: 32 passed, 0 failed, 20 skipped (the page specs on mobile, by design);
- the visual baselines of the ten routes: 48 light, dark and high-contrast images regenerated for these routes only (`VISUAL_ROUTES_FILE`), then the re-run compare passes (3 of 3).
- Seeds: `e2e/hr-seed.js` `dscSeed` (on top of `attSeed`: HR opened a case about Asha with a show-cause to answer within three days and one about Bhanu); `e2e/bd-seed.js` `bdSeed` (two executives, the director, estimation and commercial managers; two clients; a lead qualified and converted to an opportunity with the go-ahead in pre-bid and a follow-up; a lead waiting for review; a draft lead; an identified opportunity and a qualified one sent for the go-ahead).
- Regression specs updated for the questions now asked: `e2e/bd.spec.js` (the confirms of sending, converting, moving and the go-ahead accepted; the pipeline tab's refusals read from `op-track-error`).
- Shared pieces: `src/client/modules/bd/parts.jsx` (interactions checked first, removal asked first, one action at a time; approvals and audit in India time with events in words; also used by Client 360) and `src/client/modules/bd/cls.js` (the HR area's "Read on", summary, reason panel and address helpers, with `hr-pages.css`); the 44 px rule for links on the business development pages only (`bd-pages`).

Commit: `e0805292`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P271 onwards.
