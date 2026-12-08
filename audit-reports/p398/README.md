# P398 Issue Instruction

The registered route is `/site/instruction-issue`, permission `site.instruction.create`, menu: yes (Site), flag `ff.site.p1404`. Floorplan Report/form (audit: Migrated). Source `src/client/modules/site/InstructionIssuePage.jsx`.

Roles: The project or construction manager registers instructions received and issues site instructions and memos; the site engineer does not hold `site.instruction.create`.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p398-before-1280.png) | [After](p398-after-1280.png) |
| Tablet 768 × 1024 | [Before](p398-before-768.png) | [After](p398-after-768.png) |
| Phone 360 × 740 | [Before](p398-before-360.png) | [After](p398-after-360.png) |

Baseline at `e6290f38` as PM (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a subject, sender or recipients missing sent and refused; issuing on one click; a failure after the draft was made creating a second draft on retry; an edit that sends no recipients wiping those saved (the server's record does not return `partiesPlanned`); inline styles.

## Hooks and services traced

- `GET /site/instructions/sites`, `/options?siteId`.
- `POST /site/instructions`, `PATCH /site/instructions/{id}`.
- `POST /site/instructions/{id}/submit`.

## Changes (no role or business effect)

- The form checked (`checkInstruction`: site, date, sender 2–160, subject 3–200, due not before the date, an internal site instruction's recipients, a back-charge's subcontractor and amount) in a summary linked to each field (`ins-error`, `ins-recipients-error`).
- Registering, issuing and sending for approval asked first, naming the subject and the recipients; working labels.
- A draft made before a failed send is kept and updated on retry (`ins-made`), never duplicated; an edit that leaves the recipients untouched keeps those saved (`ins-recipients-kept`).
- Labels with units (₹); inline styles replaced by classes; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-238)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| A subject of 2 characters | PM | on | Said on the field; no request sent | Pass |
| No recipient | PM | on | Said on the recipients; no request sent | Pass |
| Issue to the mason gang | PM | on | Asked first naming the gang; dismissed sends nothing | Pass |
| Restricted role | SE | on | No access, names `site.instruction.create` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

For the module owner: `GET /site/instructions/{id}` does not return the recipients planned (`partiesPlanned`), so an edit cannot show them; the page now keeps the saved recipients when they are left untouched, but the record should return them.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P399.
