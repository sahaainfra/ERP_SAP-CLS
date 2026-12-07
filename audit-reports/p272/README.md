# P272 Client 360

The registered route is `/bd/client`, permission `bd.client.view`, menu: hidden (opened from Clients), flag `ff.bd.p0801`. Floorplan Overview. Source `src/client/modules/bd/ClientPage.jsx`.

Roles: A business development executive reads a client’s pipeline, contacts and interactions and keeps the contact map.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p272-before-1280.png) | [After](p272-after-1280.png) |
| Tablet 768 × 1024 | [Before](p272-before-768.png) | [After](p272-after-768.png) |
| Phone 360 × 740 | [Before](p272-before-360.png) | [After](p272-after-360.png) |

Baseline at `a2768fe0` as BD. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; the contact form sent unchecked; a stance change and a removal sent without a question; the partner link to the dead `/mdm/partners`; figures without the exact value.

## Hooks and services traced

- `GET /bd/clients/:id`.
- `POST /bd/clients/:id/contacts`, `PUT`/`DELETE /bd/contacts/:id`.
- `GET /bd/interactions?entity=CLIENT`.

## Changes (no role or business effect)

- The tab is in the address (`tab=`); “Read on … at …” in India time (`c360-asof`); figures carry the exact value as a title.
- `checkContact` (a name of 2, a phone of digits, a valid e-mail, influence 1–5) in a summary (`ct-error`) linked to each field; a stance change and a removal ask first (a dismissed change puts the select back); one action at a time.
- Partner link to `/admin/partners/partner` with `mdm.record.view`; opportunity and lead links by right.

## Acceptance checks (`e2e/bd-tender-pages.spec.js`, FR-112)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Clients | BD | on | Not in the menu; figures equal to the server’s | Pass |
| Tab in the address | BD | on | Reload keeps Contacts | Pass |
| Contact checked first | BD | on | Short name, a word as phone, a bad e-mail, level 7: listed; link focuses the field; values kept; nothing sent | Pass |
| Stance asks | BD | on | Dismissed: nothing sent, select back; accepted: one PUT | Pass |
| Removal asks | BD | on | Dismissed: nothing sent | Pass |
| Restricted role | EMP | on | No access, names `bd.client.view` | Pass |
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
