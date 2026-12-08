# P351 VDR Item

The registered route is `/engg/vdr-item`, permission `engg.vdr_item.view`, menu: no (reached from the VDR tracker), flag `ff.engg.p1104`. Floorplan Form (audit: Migrated, partly). Source `src/client/modules/engg/VdrItemPage.jsx`.

Roles: Design reviews vendor documents and records the review code; planning registers them; the project manager reads.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p351-before-1280.png) | [After](p351-after-1280.png) |
| Tablet 768 × 1024 | [Before](p351-before-768.png) | [After](p351-after-768.png) |
| Phone 360 × 740 | [Before](p351-before-360.png) | [After](p351-after-360.png) |

Baseline at `e66d5179` as DESIGN (synthetic `lettersSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the status and dates without the time they were read; receive, the review code and sharing with the supplier sent on one click; withdraw, cancel and amend asked in a browser prompt; print opened without saying when it failed.

## Hooks and services traced

- `GET /engg/vdr-items/{id}`.
- `PATCH /engg/vdr-items/{id}` (share with the supplier, with `rowVersion`).
- `POST /engg/vdr-items/{id}/{receive|submit|withdraw|cancel|amend}`.
- `DELETE /engg/vdr-items/{id}`.
- `GET /engg/vdr-items/{id}/print` (through `fetchEnggFile`).

## Changes (no role or business effect)

- “Read on … at …” in India time with Refresh (`vdr-asof`).
- Receive, the review code, sharing and delete asked first; each sent once with a working label.
- Withdraw, cancel and amend take their reason on the page (`vdr-reason`) instead of a browser prompt; the text stays when the server refuses.
- Print through `fetchEnggFile`, saying when offline or refused; 44 px targets; the links to the tracker and deliverable kept.

## Acceptance checks (`e2e/w06-pages.spec.js`, FR-191)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the tracker | DESIGN | on | The server's document and status, India time | Pass |
| Review code | DESIGN | on | Asked first; dismissed sends nothing | Pass |
| Restricted role | BD | on | No access, names `engg.vdr_item.view` | Pass |
| Three sizes | DESIGN | on | No overflow, 44 px, no axe | Pass |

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

Commit: `cea2d5b8` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P352.
