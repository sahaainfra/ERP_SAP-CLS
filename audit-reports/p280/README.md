# P280 Credentials

The registered route is `/bd/credentials`, permission `bd.credential.view`, menu: yes, flag `ff.bd.p0803`. Floorplan List. Source `src/client/modules/bd/CredentialsPage.jsx`.

Roles: The estimation manager keeps the company’s completion certificates and work orders and sees where each was used.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p280-before-1280.png) | [After](p280-after-1280.png) |
| Tablet 768 × 1024 | [Before](p280-before-768.png) | [After](p280-after-768.png) |
| Phone 360 × 740 | [Before](p280-before-360.png) | [After](p280-after-360.png) |

Baseline at `a2768fe0` as BD. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a credential could not be opened from the desktop table; the open credential lost on reload; the form sent unchecked; buttons could be pressed twice.

## Hooks and services traced

- `GET /bd/credentials`, `GET /bd/credentials/:id`.
- `POST/PUT /bd/credentials`.

## Changes (no role or business effect)

- Rows open the credential (`rowHref`), kept in the address (`cred=`); `checkCredential` (a title, value from 0, validity, at most 20 tags of 40) in a summary (`cr-error`) linked to each field; one action at a time; validity in words; tenders where used by right; links by right.

## Acceptance checks (`e2e/bd-tender-pages.spec.js`, FR-120)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Reached from the menu | BD | on | Rows equal to the server’s count; no Add credential | Pass |
| Open from the table | BD | on | Row opens the detail in the address; reload keeps it; its tender linked; close clears it | Pass |
| Summary first | EST | on | Short title, negative value, validity before completion: listed; link focuses; values kept; nothing sent | Pass |
| Saved once | EST | on | One POST; the new credential opens | Pass |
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
