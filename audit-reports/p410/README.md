# P410 New Material Request

The registered route is `/proc/material-requests/new`, permission `proc.material_request.create`, menu: yes (Procurement), flag `ff.proc.p1501`. Floorplan Form. Source `src/client/modules/proc/MaterialRequestNewPage.jsx`.

Roles: The site engineer, storekeeper, procurement and planning raise a request on the phone; it is sent to the construction manager for approval.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p410-before-1280.png) | [After](p410-after-1280.png) |
| Tablet 768 × 1024 | [Before](p410-before-768.png) | [After](p410-after-768.png) |
| Phone 360 × 740 | [Before](p410-before-360.png) | [After](p410-after-360.png) |

Baseline at `f7af75a5` as SE (synthetic `siteControlSeed` data: project Tower K, a closed month and a draft week, an approved and a draft norm, a loss, ledger postings with one unallocated subcontract bill, stock at two stores). After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: no checks before sending (a date in the past, a quantity of zero, no lines only refused by the server); save and send disabled with no reason given; sending not asked; only the form-level error shown; every control sized by inline styles; a failed stock look-up silent.

## Hooks and services traced

- `GET /proc/projects`, `GET /proc/material-requests/options?projectId`.
- `GET /proc/availability?projectId&siteId&itemId` (the free stock under each line).
- `POST /proc/material-requests`, `POST /proc/material-requests/:id/submit`.
- `ItemSelector` (shared).

## Changes (no role or business effect)

- `checkMr` (`proc/mr-checks.js`): the project and site, a required-by date not before today, at least one line (at most 200), each with a quantity above 0 (at most 3 decimals) and a unit, a purpose up to 500; in a summary whose lines move to the field (`mrn-error`).
- Sending asked first (“with n line(s)”); both buttons with a working label and never pressed twice; what was typed kept when the server or the connection fails.
- Every control at 44 px and the sending buttons at the large target by class (`proc-cls.css`), no inline styles; each line a labelled group; a failed stock look-up said.

## Acceptance checks (`e2e/w08-site-control.spec.js`, FR-250)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Nothing filled | SE | on | “Choose the site”, “Add at least one item” | Pass |
| A past date and no quantity | SE | on | Both said; the summary link moves focus to the quantity; nothing sent | Pass |
| Limited connectivity | SE | on | The save fails: said; quantity and purpose kept | Pass |
| Send asked first | SE | on | Cancel sends nothing; OK sends and opens the request | Pass |
| Restricted role | BD | on | No access, names `proc.material_request.create` | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every time and “Read on … at …” on the page is India time (`Asia/Kolkata`).

Module invariant M-PROC (W07, all through the server's own routes, rules unchanged): a material request names the site, the day it is needed and its items; the free stock at the site, nearby stores and the central warehouse is shown before more is bought; the construction manager approves; rates are never shown to the site engineer; approval by value stays the server's. India time.

Other checks run for this change:
- gates: `design_literals` (baseline lowered), `ui_v3_audit`, `i18n_coverage --check` (Hindi 100 %), `i18n_hardcoded`, `nav_check`, `flag_catalogue`, `secret_scan`, `route_check`, `e2e_isolation_audit` (the new seed registered), typecheck, eslint: all pass;
- unit tests `tests/w08-site-control-checks.test.js` (period, norm, loss, allocation, month, material request, every key worded in English, Hindi and Telugu for site and English and Hindi for procurement): 9 passed; the full unit suite: see the follow-up commit;
- E2E `w08-site-control` (FR-241 to FR-250): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- regressions `site-progress`, `site-productivity`, `site-control`, `proc-requests`, `w08-site-records` on desktop and mobile: all passed (the specs answer the questions now asked first and read the new wording of a short reason);
- visual baselines of the ten routes refreshed.

Commit: `21aaedd9` (pages). Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P411.
