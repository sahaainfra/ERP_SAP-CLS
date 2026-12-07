# P186 Offer Builder

The registered route is `/hr/offers/offer`, permission `hr.offer.view` (DIR, HRMGR, AUD), flag `ff.hr.p0702`. Floorplan Form. Source `OfferBuilderPage.jsx`.

Roles: HR makes, sends, amends and records offers (`hr.offer.create` and the offer actions); the director and the auditor read them; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p186-before-1280.png) | [After](p186-after-1280.png) |
| Tablet 768 × 1024 | [Before](p186-before-768.png) | [After](p186-after-768.png) |
| Phone 360 × 740 | [Before](p186-before-360.png) | [After](p186-after-360.png) |

Baseline at `c78803da` as HRMGR, the offer of a selected candidate after joining (approved and accepted). No overflow, no axe finding at any size. Targets under 44 px: 2 at 1280, 2 at 768, 3 at 360. Findings: the back links 18 px and the Print link 24 px; the form's server errors in one line; a failed breakup preview shown as the form's error; buttons disabled until a designation was chosen without saying why; Cancel left without asking; a reason panel that hid the server's refusal; notes, facts and the preview in English only.

## Hooks and services traced

- `useQuery([hr, offer, id])` → `GET /hr/offers/:id`; `[hr, candidate]` → `GET /hr/candidates/:id`.
- `POST /hr/offers/preview` (400 ms after typing), `POST /hr/offers`, `PATCH /hr/offers/:id`, `POST /hr/offers/:id/{submit,withdraw,cancel,amend,send,accept}`, `DELETE /hr/offers/:id`.

## Changes (no server change, no role or business effect)

- Exported `checkOffer(v, today)`: designation, CTC in rupees above zero, joining not before today, 1–60 open days; every problem in a summary at the top (`ob-summary`), each a link to its field, with the server's field refusals in the same summary; the breakup preview's failure said apart (`ob-preview-error`).
- The buttons say they are working and cannot be pressed twice; Cancel asks first when something was typed; the actions guard against a second press, check a reason of at least 5 characters on the page and show the server's refusal inside the reason panel.
- The time a saved offer was read (`ob-asof`); facts, notes and preview texts in en, hi and te; 44 px targets (`hr-cls`).

## Acceptance checks (`e2e/hr-deploy-pages.spec.js`, FR-26)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from Offers | HRMGR | on | Offer row → `/hr/offers/offer?id=` | Pass |
| Facts = server | HRMGR | on | Title and CTC ₹8,00,000 = `GET /hr/offers/:id`; read time shown | Pass |
| Short reason | HRMGR | on | "at least 5 characters" said; status unchanged on the server | Pass |
| Withdraw | HRMGR | on | Note "Withdrawn"; server status changed; the draft opens as the form | Pass |
| Form summary | HRMGR | on | Empty CTC and a past joining date listed; row version unchanged; link focuses the CTC field | Pass |
| Cancel asks | HRMGR | on | One confirm; still on the offer | Pass |
| Saved once | HRMGR | on | CTC 820000 on the server | Pass |
| Reader | AUD | on | Facts, no action | Pass |
| Restricted role | EMP | on | No access, names `hr.offer.view` | Pass |
| No candidate | HRMGR | on | The "make an offer from a selected candidate" state | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Module invariant (M-HR): location, accuracy tolerance, overnight shifts, rosters, offline retry, duplicate punches, evidence privacy, approver separation, register totals and locked-period adjustment belong to the attendance routes and the server; this page changes none of their rules (it calls the same endpoints with the same bodies). Timezone: every date and "Read on … at …" on the page is India time (`Asia/Kolkata`).

Not covered here: limited connectivity was not exercised for this route (the shared query states keep their existing offline and retry behaviour, unchanged).

Other checks (same run for P186–P200):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030), the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `attendance-register`, `attendance`, `deploy`, `deployments`, `design-literals`, `employees`, `gates`, `gates-p0714`, `gates-pack68`, `hr-lifecycle-thread`, `recruitment` and the i18n tests: 80 of 80 pass (a full-suite run was stopped at 1 221 passed, 0 failed, of 1 381 because of its length);
- E2E `hr-deploy-pages` (FR-26 to FR-40): 15 passed on desktop, 15 skipped on mobile by design;
- E2E regression on desktop and mobile: `hr-recruit-pages`, `hr-pages`, `deployments`, `attendance`, `recruitment`, `employees` (27 passed, 13 skipped by design);
- the visual baselines of the 15 routes were regenerated (90 images: 6 of the 9 per route changed) and the re-run passes.
- Seed note: `e2e/hr-seed.js` `hrDeploy` marks the company's site active (the board and the roster list active sites only).

Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults).
