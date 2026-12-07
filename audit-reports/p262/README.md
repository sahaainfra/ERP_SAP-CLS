# P262 My Disciplinary Cases

The registered route is `/disciplinary/mine`, permission `hr.separation.view` (every internal role and EMP (not GUARD): the cases that concern the person), flag `ff.hr.p0713`. Floorplan Form. Source `src/client/modules/hr/DisciplinaryPage.jsx` (the same page as P261).

Roles: An employee sees only the cases that concern them, without the file and the inquiry notes, and answers a show-cause; HR is told.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p262-before-1280.png) | [After](p262-after-1280.png) |
| Tablet 768 × 1024 | [Before](p262-before-768.png) | [After](p262-after-768.png) |
| Phone 360 × 740 | [Before](p262-before-360.png) | [After](p262-after-360.png) |

Baseline at `544b21ab` as EMP (Asha, a show-cause issued to her). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the case shown was not kept; the answer was sent unchecked, with no question, and could be pressed twice; the timeline in UTC; the heading said the register's name.

## Hooks and services traced

- `useQuery([ext, cases])` → `GET /hr/disciplinary` (the server keeps only the person's own).
- `POST /hr/disciplinary/:id/respond` (`{ text }`).

## Changes (no role or business effect)

- The page says "My Disciplinary Cases"; the case shown in the address (`case=`); no new-case button.
- Exported `checkAnswer` (at least 10 characters) said in a summary (`dc-summary`), the text kept; sending the answer asks first (it cannot be changed); one send at a time; the timeline and "Read on …" in India time; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/bd-pages.spec.js`, FR-102)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Own only | EMP | on | One row = `GET /hr/disciplinary` for her; no file text | Pass |
| Case in address | EMP | on | `/disciplinary/mine?case=` kept on reload | Pass |
| Answer checked | EMP | on | "Sorry": said; nothing sent | Pass |
| Answer asks | EMP | on | Accepted: one POST, RESPONDED | Pass |
| Restricted role | GUARD | on | No access, names `hr.separation.view` | Pass |
| Three sizes | EMP | on | No overflow, 44 px, no axe | Pass |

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
