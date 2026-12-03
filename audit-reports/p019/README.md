# P019 Dead Letters

The route `/admin/operations/dead-letters` uses `core.events.view` and company flag `ff.core.p0104`. Implementation commit `7f14db4e` follows GitHub main at `c05ce29d`, the captured baseline. The brief supplied no pinned SHA or approved device reference. The separate prompt contract, M-CORE contract, floorplan and execution guide were unavailable. The repository UI audit identifies this route as a List report exception. The changes use the Operations monitor’s filter sheet, URL state, pager and responsive table conventions.

## Acceptance

| Scenario | Verified result |
|---|---|
| Company and role | SYSADM reached the route from the Technical Console and read masked payloads. PM and a company with the feature disabled had neither a menu entry nor direct page access. The API suite checked denial of unauthorized and cross-company mutations. |
| Filters and pages | With 26 matching synthetic dead letters, a second consumer, a discarded record and a second company, the first 25 IDs matched the API in the selected order. A newer update on an older ID took precedence. Equal timestamps used descending IDs. An out-of-range request returned to the last page. |
| Navigation and keyboard | Keyboard activation opened a masked payload. Back restored the filtered second page and focus, and Forward reopened the payload. The phone filter sheet returned focus to its trigger. |
| CSV and audit | The download matched the seven established columns byte for byte, with the one record on the current page, a quoted error and an IST timestamp. The audit request contained the active URL parameters and one exported row. |
| Service interruption | A delayed filter request hid the previous rows and disabled export. The subsequent failure showed its correlation ID. Retry preserved the filter and reported the empty state. |
| Resolution | ITADM submitted a reason for each re-drive and discard. Each operation removed the row from the dead queue, recorded its reason and produced one matching outbox event. The event and job suites exercised backoff, retry limits, idempotency and audit. SYSADM remained view-only. These actions do not issue document numbers or change financial years. |

## SYSADM screenshots

| Chromium viewport | Baseline | Updated |
|---|---|---|
| Desktop, 1280 × 800 | [Before](screens/before-desktop.png) | [Filtered page](screens/after-desktop.png) |
| Tablet, 768 × 1024 | [Before](screens/before-tablet.png) | [Filtered page](screens/after-tablet.png) |
| Phone, 360 × 740 | [Before](screens/before-mobile.png) | [Filtered page](screens/after-mobile.png) · [Filter sheet](screens/mobile-sheet.png) |

Visual sign-off is pending. The screenshots are ready for owner review.

## Verification

Production build, TypeScript, scoped ESLint, whitespace validation and the 5,327-route registry check passed. All 55 selected unit and API tests passed. All nine P019 browser scenarios passed. Of 75 neighboring browser checks, 71 passed on the first run. Two encountered a shared Playwright trace-directory collision, the Operations menu assertion timed out during a concurrent rebuild, and tablet Schedules reused the phone schedule fixture. All four passed on isolated reruns. [Check results](checks.txt)
