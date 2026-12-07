# P204 Crew Punch

The registered route is `/att/crew-punch`, permission `att.punch.crew` (HRMGR, WSUP), flag `ff.hr.p0705`. Floorplan Form (phone). Source `CrewPunchPage.jsx`.

Roles: The supervisor of the crew punches for its members (and HR); every punch names the supervisor as recorder; others may not.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p204-before-1280.png) | [After](p204-after-1280.png) |
| Tablet 768 × 1024 | [Before](p204-before-768.png) | [After](p204-after-768.png) |
| Phone 360 × 740 | [Before](p204-before-360.png) | [After](p204-after-360.png) |

Baseline at `d09ff34c` as WSUP with the crew of three workers. No overflow, no axe finding at any size, before or after. Targets under 44 px: 2 at 1280, 2 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the two links under the page under 44 px; crew and In or Out not kept; the send button disabled with no word of what was missing; the send could be started twice; "Punch IN for n" and the result counts in English only.

## Hooks and services traced

- `useQuery([att, crew, id])` → `GET /hr/crews/:id`; offline: `useOffline().masters.my_crews`.
- `POST /att/punches/crew` (one group id per attempt); offline `enqueue({type: crew_punch})` with the photo.

## Changes (no server change, no role or business effect)

- The crew and In or Out in the address (`crew=`, `type=OUT`).
- What is still needed is said (tick a member, take the group photo); send says it is working and cannot be started twice; "Members: n · read on …" (`cp-asof`).
- Texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-44)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Members = server | WSUP | on | Rows = current employee members of `GET /hr/crews/:id`; read time | Pass |
| Crew, type in address | WSUP | on | `crew=…&type=OUT` opens on OUT; IN drops `type=`; reload keeps the crew | Pass |
| What is needed | WSUP | on | Both, then the photo, then nothing | Pass |
| Sent once | WSUP | on | "3 of 3 recorded"; one POST | Pass |
| Restricted role | EMP | on | `POST /att/punches/crew` → 403 | Pass |
| Three sizes | WSUP | on | No overflow, 44 px, no axe | Pass |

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
