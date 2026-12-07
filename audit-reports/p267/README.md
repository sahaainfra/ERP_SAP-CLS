# P267 Opportunity Pipeline

The registered route is `/bd/pipeline`, permission `bd.opportunity.view` (BD (makes and moves its own), DIR (everything, the go-ahead above ₹10 crore and direct awards), EST and COMMGR (read all)), flag `ff.bd.p0801`. Floorplan Form (board). Source `src/client/modules/bd/PipelinePage.jsx`.

Roles: The opportunities in a column for each stage with value and weighted value; the owner moves a card by dragging or by Move to; the server decides (a tender stage needs the go-ahead; a win does not come from here).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p267-before-1280.png) | [After](p267-after-1280.png) |
| Tablet 768 × 1024 | [Before](p267-before-768.png) | [After](p267-after-768.png) |
| Phone 360 × 740 | [Before](p267-before-360.png) | [After](p267-after-360.png) |

Baseline at `544b21ab` as BD (identified, qualified and pre-bid opportunities). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the filters lost on reload; a move went at once with no question and several could run together; refusals in one line; no read time; small card links.

## Hooks and services traced

- `useQuery([bd, board, filters])` → `GET /bd/reports/board?sector=&region=&owner=`.
- `POST /bd/opportunities/:id/track` (`{ stage, version }`).

## Changes (no role or business effect)

- The filters in the address (`sector=`, `region=`, `owner=`), kept on reload and Back, with Clear.
- A move (list or drag) asks first, naming the card and both stages; one move at a time (every list waits, the card says it is moving); the version read is sent, so a change made meanwhile is refused, not overwritten; refusals in a summary with the reference; "Read on …"; links by right; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/bd-pages.spec.js`, FR-107)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Totals = server | BD | on | Open count = `GET /bd/reports/board` | Pass |
| Filter in address | BD | on | `sector=BUILDING` kept on reload; one card | Pass |
| Move asks | BD | on | Dismissed: nothing sent, the card stays; accepted: one POST, in Qualified | Pass |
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
