# P205 Kiosk Mode

The registered route is `/att/kiosk`, permission `att.punch.kiosk` (HRMGR, PM, CM, SE, WSUP, SECMGR), flag `ff.hr.p0705`. Floorplan Form (tablet). Source `KioskPage.jsx`.

Roles: Site roles and security run a gate tablet: a badge code or QR and a photo make the worker's punch; others may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p205-before-1280.png) | [After](p205-after-1280.png) |
| Tablet 768 × 1024 | [Before](p205-before-768.png) | [After](p205-after-768.png) |
| Phone 360 × 740 | [Before](p205-before-360.png) | [After](p205-after-360.png) |

Baseline at `d09ff34c` as SE with the site chosen. No overflow, no axe finding at any size, before or after. Targets under 44 px: 0 at 1280, 0 at 768, 0 at 360 before; 0, 0 and 0 after. Findings: no target under 44 px; In or Out not kept (an exit gate tablet reopened on In); the answer cleared after 5 s with no word; the scan and camera errors, "Punch IN/OUT" and "In at …" in English only.

## Hooks and services traced

- `useQuery([att, today, siteId])` → `GET /att/punches/today?siteId=`; the site kept in `localStorage` (unchanged).
- `POST /att/punches/kiosk` with a fresh idempotency key per punch.

## Changes (no server change, no role or business effect)

- In or Out in the address (`type=OUT`).
- The answer counts down the seconds before it clears (`ki-left`); a punch cannot be sent twice; the time the recent list was read (`ki-asof`).
- Texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-45)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| In or Out in address | SE | on | `type=OUT` opens on Out; In drops it | Pass |
| Recent = server | SE | on | Rows = `GET /att/punches/today` (first 8); read time | Pass |
| Welcome and countdown | SE | on | "Welcome", "clears in"; the badge empty again within 9 s | Pass |
| Unknown card | SE | on | "not known" | Pass |
| Restricted role | EMP | on | `POST /att/punches/kiosk` → 403 | Pass |
| Three sizes | SE | on | No overflow, 44 px, no axe | Pass |

Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/att-pages.spec.js` (all through the server's own routes, rules unchanged): location allowed and declined, the accuracy read (FR-43); an overnight shift's examples (FR-41); offline retry and the same punch sent twice made once (FR-43); the selfie and the review kept to reviewers, nobody reviewing their own punch (FR-46); approver separation and a correction in a locked period raised as arrears (FR-50); the register's totals and the locked period shown (FR-48). Not exercised here: a changed roster (covered for the roster planner, P199, FR-39) and accuracy tolerance at the fence edge (the server's rule, unit-tested in `tests/punches.test.js`).

Other checks (same run for P201–P210):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `attendance-register`, `attendance`, `punches`, `client-route-permissions`, `ui-v3` and the i18n tests (`i18n-lint`, `i18n-words`, `i18n-api`): 47 of 47 pass (the full unit suite was not run: it takes over 25 minutes);
- E2E `att-pages` (FR-41 to FR-50): 10 passed on desktop, 10 skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression on desktop and mobile: `attendance`, `punches`, `register`, `labour` (18 passed);
- the visual baselines of the 10 routes were regenerated (36 of 90 light, dark and high-contrast images changed, the rest identical) and the re-run passes.
- Seed: `e2e/hr-seed.js` `attSeed` (a fenced site, a crew, an approved policy assigned to the company, last month's punches with one missing, today's punches inside and outside the fence, a regularisation sent).

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
