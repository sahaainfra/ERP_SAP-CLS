# P395 Site Diary

The registered route is `/site/diary`, permission `site.diary.view`, menu: yes (Site), flag `ff.site.p1403`. Floorplan List report (audit: Migrated, partly). Source `src/client/modules/site/DiaryPage.jsx`.

Roles: The site engineer writes and signs the day's notes; managers read them.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p395-before-1280.png) | [After](p395-after-1280.png) |
| Tablet 768 × 1024 | [Before](p395-before-768.png) | [After](p395-after-768.png) |
| Phone 360 × 740 | [Before](p395-before-360.png) | [After](p395-after-360.png) |

Baseline at `e6290f38` as SE (synthetic `siteRecordsSeed` data). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: notes too short or long sent and refused; signing a note or the whole day on one click though it cannot be undone; deleting on one click; the signed time raw; line breaks lost; no read time.

## Hooks and services traced

- `GET /site/diary/sites`, `/{id}`.
- `POST /site/diary`, `PATCH /{id}`, `DELETE /{id}`.
- `POST /site/diary/{id}/sign`, `POST /site/diary/sign-day`.
- List `GET /site/diary` through `ListReport`.

## Changes (no role or business effect)

- A note checked (`checkDiary`: 3 to 4000 characters, site and day for a new one) in a summary linked to the field; a note when added.
- Signing a note and signing the day asked first, naming the site and day, as they cannot be undone; deleting asked first; working labels.
- “Read on … at …” (`diary-asof`); the signed time in India time; the text keeps its lines (`.st-pre`).
- The list in the address; 44 px targets.

## Acceptance checks (`e2e/w08-site-records.spec.js`, FR-235)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| The diary list | SE | on | Listed | Pass |
| A 2-character note | SE | on | Said on the field; no request sent | Pass |
| One entry | SE | on | Read time | Pass |
| Sign | SE | on | Asked first with the day; dismissed leaves it unsigned | Pass |
| Restricted role | BD | on | No access, names `site.diary.view` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-SITE (all through the server's own routes, rules unchanged): evidence from the site is a photo with its time and position from the phone; the progress report is sent through the offline engine, its waiting count and state always in sight, and uploads are accepted only when the server has them; a quantity corrected after the offer needs a reason the server checks; the work is authorised and reported against named work fronts; one daily report per site, day and scope. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-records-checks.test.js` (report window, weather, hindrance and closing, diary, visit, instruction, every key worded in English, Hindi and Telugu): 7 passed; with the site, design, i18n, route-permission and `tst-page-audit` tests: 72 passed; the full unit suite (2164 tests): all pass after the two new test files named their parts (the test catalogue needs nine in ten tests to belong to a part);
- E2E `w08-site-records` (FR-231 to FR-240): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-conditions`, `site-dpr`, `site-instructions`, `site-progress`, `bi-reports` on desktop and mobile: all passed (the specs answer the questions now asked first, read the reconciliation's site as the row header and find a recipient's compliance error beside it);
- visual baselines of the ten routes refreshed at 360 px (the baseline identity sees the no-access state; the change is in the shared shell at that width, as in the P381–P390 refresh).

Commit: `9bd438a9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P396.
