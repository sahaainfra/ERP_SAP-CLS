# P353 Letter

The registered route is `/engg/letter`, permission `engg.letter.view`, menu: no (reached from the correspondence register), flag `ff.engg.p1105`. Floorplan Form (audit: Migrated, partly). Source `src/client/modules/engg/LetterPage.jsx`.

Roles: Document control edits, submits, issues and closes letters; the assignee acknowledges; the approver approves in the inbox.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p353-before-1280.png) | [After](p353-after-1280.png) |
| Tablet 768 × 1024 | [Before](p353-before-768.png) | [After](p353-after-768.png) |
| Phone 360 × 740 | [Before](p353-before-360.png) | [After](p353-after-360.png) |

Baseline at `e66d5179` as DOC (synthetic `lettersSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the tab lost on reload; submit, issue, close and delete sent on one click; withdraw, cancel and amend asked in a browser prompt; the edit, acknowledgement and issue forms sent with no check; the thread an indented list drawn with inline styles; no message when opened without an id.

## Hooks and services traced

- `GET /engg/letters/{id}`.
- `GET /engg/letters/{id}/thread`.
- `PATCH /engg/letters/{id}` (with `rowVersion`).
- `POST /engg/letters/{id}/{submit|issue|acknowledge|close|withdraw|cancel|amend}`.
- `DELETE /engg/letters/{id}`.
- `GET /engg/letters/{id}/print` (through `fetchEnggFile`).

## Changes (no role or business effect)

- The tab in the address (`useAddressTab`), “Read on … at …” in India time (`lt-asof`).
- Submit, issue, close and delete asked first; withdraw, cancel and amend take their reason on the page (`lt-reason`); amend opens the new version.
- The edit (`checkLetterEdit`), acknowledgement (`checkAck`) and issue forms checked before sending, each with its own summary linked to the fields, the values kept; edits carry `rowVersion`.
- The thread a list with its depth as a token (`--eg-depth`); “no letter chosen” (`lt-none`) when opened without an id; print through `fetchEnggFile`; 44 px targets.

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-193)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the register | DOC | on | The server's letter, India time | Pass |
| Tab in the address | DOC | on | Kept on reload | Pass |
| Edit with an empty subject | DOC | on | Summary; nothing sent; the value kept | Pass |
| Submit and delete | DOC | on | Each asked first; dismissed sends nothing | Pass |
| No id | DOC | on | Says no letter is chosen | Pass |
| Three sizes | DOC | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-ENGG (all through the server's own routes, rules unchanged): drawing revisions keep their supersedes links and approval trail; a vendor document's review code and resubmissions stay the server's; letters keep their thread (a reply keeps its parent), an issued letter is not edited and a time bar's days left are counted by the server; approvals stay in the workflow inbox; download and print stay accessible; no IFC model or native DWG processing is inferred (files are shown as stored). Edits are sent with the version read; maker and checker kept apart; India time.

Other checks (same run for P351–P370):
- eslint, the typecheck, the design-literal ratchet (1 009 lengths, unchanged), the page audit (up to date), route check (5 327 routes) and navigation check (756 pages), flag catalogue (281 flags), i18n coverage (`--check`, ratchet held; Hindi and Telugu given for every new text: 20 engineering, 58 budget and 41 planning keys), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit recognises `lettersSeed`, `budPagesSeed` and `planPagesSeed`) and the secret scan pass;
- unit tests `tests/w06-cls-checks.test.js` (letters, acknowledgements, time bars; budget lines, adjustments, phasing, generation, changes, check settings, department budgets and spreads, allocation rules and runs; schedules, activities, links, progress, bulk edits and generation): 12 passed. Full unit run: 2 141 tests, 2 124 passed, 17 skipped (PostgreSQL not available), 0 failed;
- E2E `w06-pages` (FR-191 to FR-210): 20 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `engg`, `rfi`, `letters`, `epc`, `engg-docs-pages`, `budget`, `budget-changes`, `budget-check`, `dept-budget`, `plan`, `plan-baselines`, `plan-delays`, `plan-gantt` and `plan-lookahead`: 31 passed on desktop;
- the visual baselines of the twenty routes (light, dark and high-contrast) regenerated for these routes only (`VISUAL_ROUTES_FILE`).
- Seed: `e2e/w06-pages-seed.js` — `lettersSeed` (on `enggDocsSeed`: an overdue inward instruction, its outward draft reply, a time bar with 8 days left, the vendor document received); `budPagesSeed` (Alpha towers with budget v1 approved by the chain and a draft revision, a PO of 1,00,000 and a GRN of 40,000, a check setting in force and one waiting; Beta bridge without a budget; the HR department budget of 1,80,000 approved, 18,500 posted, an overhead rule in force); `planPagesSeed` (Tower A, a six-day calendar in force, the working schedule with the RCC floor cycle for three floors calculated).
- Regression specs updated: `budget`, `budget-changes`, `budget-check`, `dept-budget`, `letters`, `plan` and `epc` accept the new confirmations; `budget` and `dept-budget` give the revision's reason on the page instead of a browser prompt.

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P354.
