# P276 New Tender

The registered route is `/bd/tender/new`, permission `bd.tender.create`, menu: hidden (opened from Tenders), flag `ff.bd.p0802`. Floorplan Report (form). Source `src/client/modules/bd/creators.jsx (`NewTender` = `<TenderPage create />`)`.

Roles: A business development executive records a new tender and saves it as a draft or sends it for registration.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p276-before-1280.png) | [After](p276-after-1280.png) |
| Tablet 768 × 1024 | [Before](p276-before-768.png) | [After](p276-after-768.png) |
| Phone 360 × 740 | [Before](p276-before-360.png) | [After](p276-after-360.png) |

Baseline at `a2768fe0` as BD. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the form sent unchecked; sending with no question; buttons could be pressed twice.

## Hooks and services traced

- `POST /bd/tenders` (`{ …, submit }`).

## Changes (no role or business effect)

- `checkTender` in a summary (`td-error`) linked to each field, with the server’s refusals; sending asks first; one send at a time; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/bd-tender-pages.spec.js`, FR-116)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the list | BD | on | Not in the menu; New tender on Tenders opens it | Pass |
| Summary first | BD | on | No authority, short name, negative EMD, opening before submission: listed; link focuses; values kept; nothing sent | Pass |
| Draft saved once | BD | on | One POST, DRAFT, the tender opens | Pass |
| Restricted role | COMMGR | on | No access, names `bd.tender.create` | Pass |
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
