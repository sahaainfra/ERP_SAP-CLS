# P394 Hindrance Register

The registered route is `/site/hindrances`, permission `site.hindrance.view`, menu: yes (Site), flag `ff.site.p1403`. Floorplan List report (audit: Migrated, partly). Source `src/client/modules/site/HindrancesPage.jsx`.

Roles: The site engineer raises and sends hindrances; the construction or project manager decides and closes them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p394-before-1280.png) | [After](p394-after-1280.png) |
| Tablet 768 × 1024 | [Before](p394-before-768.png) | [After](p394-after-768.png) |
| Phone 360 × 740 | [Before](p394-before-360.png) | [After](p394-after-360.png) |

Baseline at `e6290f38` as SE (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: a hindrance sent without the description the server needs; sending, approving and deleting on one click; withdraw, cancel and amend asked in a browser prompt; closing without checking the end date; print and PDF failing silently; times raw; history without row headers; inline styles.

## Hooks and services traced

- `GET /site/hindrances/sites`, `/options?siteId`, `/{id}`, `/{id}/history`.
- `POST /site/hindrances`, `PATCH /{id}`, `DELETE /{id}`.
- `POST /site/hindrances/{id}/{submit|withdraw|cancel|amend|close}`.
- `POST /workflow/tasks/{id}/act` (approve, return or reject).
- `GET /site/hindrances/{id}/{print|pdf}` (through `fetchSiteFile`).

## Changes (no role or business effect)

- The form checked (`checkHindrance`: title 3–200, end not before start, description up to 4000 and 5 or more to send) in a summary linked to each field (`hin-error`).
- Sending checked and asked first; deleting asked first; withdraw, cancel and amend take their reason on the page (`hin-reason-panel`); closing checked (`checkClosing`: date not before the start nor after today, notes 5 or more); the decision checked and approve asked first.
- “Read on … at …” (`hin-asof`); approved and closed times in India time; history with row headers; print and PDF say what went wrong.
- Inline styles replaced by classes (`.st-pick`, `.st-checks`); the list in the address; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-234)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The server's register | SE | on | Hindrance listed | Pass |
| A new one with a 2-character title | SE | on | Said on the field; no request sent | Pass |
| One hindrance | SE | on | Read time, history in India time with row headers | Pass |
| Send | SE | on | Asked first naming the number; dismissed sends nothing | Pass |
| Restricted role | BD | on | No access, names `site.hindrance.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P395.
