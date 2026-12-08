# P397 Site Instructions

The registered route is `/site/instructions`, permission `site.instruction.view`, menu: yes (Site), flag `ff.site.p1404`. Floorplan List report (audit: Migrated, partly). Source `src/client/modules/site/InstructionsPage.jsx`.

Roles: The project or construction manager issues, sends, decides and closes instructions; recipients acknowledge and comply; the site engineer reads them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p397-before-1280.png) | [After](p397-after-1280.png) |
| Tablet 768 × 1024 | [Before](p397-before-768.png) | [After](p397-after-768.png) |
| Phone 360 × 740 | [Before](p397-before-360.png) | [After](p397-after-360.png) |

Baseline at `e6290f38` as PM (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: tabs as buttons outside the address; sending, approving, the variation decision and deleting on one click; withdraw, cancel and amend in a browser prompt; a compliance note without a label and unchecked; closing without a note sent and refused; print and PDF failing silently; times raw; history without row headers.

## Hooks and services traced

- `GET /site/instructions/tracker`, `/{id}`, `/{id}/history`.
- `POST /site/instructions/{id}/{submit|withdraw|cancel|amend|close|variation}`, `DELETE /{id}`.
- `POST /site/instructions/{id}/recipients/{ackId}/{acknowledge|comply}`.
- `POST /workflow/tasks/{id}/act`.
- `GET /site/instructions/{id}/{print|pdf}` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The tabs are links in the address with `aria-current`; the list's state in the address; the tracker with “Read on … at …” (`ins-tracker-asof`).
- Sending, approving, the variation decision and deleting asked first naming the number; withdraw, cancel and amend take their reason on the page (`ins-reason-panel`); closing checked (notes 5 or more) with the blockers listed.
- Each recipient's compliance note labelled and checked (5 or more), its errors said beside it (`ins-ack-error`); times in India time.
- One instruction with “Read on … at …” (`ins-asof`); history with row headers; print and PDF say what went wrong; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-237)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's register | PM | on | Listed, tracker read time | Pass |
| Issued tab | PM | on | In the address, current, kept on reload | Pass |
| Send the memo | PM | on | Asked first naming the number; dismissed sends nothing | Pass |
| One instruction | PM | on | History in India time with row headers | Pass |
| Restricted role | BD | on | No access, names `site.instruction.view` | Pass |
| Three sizes | PM | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P398.
