# P203 Punch In/Out

The registered route is `/att/punch`, permission `att.punch.own` (every staff role (not the external portal roles)), flag `ff.hr.p0705`. Floorplan Form (phone). Source `PunchPage.jsx`.

Roles: Each person punches for themself at the sites they are deployed at; a punch elsewhere is a visit for the manager and the site project manager to decide; the server decides the fence (BR-01).

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p203-before-1280.png) | [After](p203-after-1280.png) |
| Tablet 768 × 1024 | [Before](p203-before-768.png) | [After](p203-after-768.png) |
| Phone 360 × 740 | [Before](p203-before-360.png) | [After](p203-after-360.png) |

Baseline at `d09ff34c` as EMP (Asha) inside the fence, with today's In punch accepted. No overflow, no axe finding at any size, before or after. Targets under 44 px: 2 at 1280, 2 at 768, 2 at 360 before; 1, 1 and 1 after. Findings: the link under the page and the hidden selfie input under 44 px (2 targets); the site and the visit switch not kept; a visit's reason left the punch button disabled with no word why; the punch could be started twice; the notes, "Punch IN/OUT" and "n waiting to be sent" in English only; no time read.

## Hooks and services traced

- `useQuery([att, context])` → `GET /att/punches/context`; `useOffline()` (queue and connection); `readPosition()` (asked only on a press).
- `POST /att/punches` with an idempotency key kept until answered; without a connection `enqueue({type: attendance_punch})` and the offline engine's `POST /off/sync`.

## Changes (no server change, no role or business effect)

- The site and the visit switch in the address (`site=`, `visit=1`); a site in the address the person is not deployed at falls back to the first.
- A visit's reason says how many more characters it needs; the punch says it is working and cannot be started twice (the same attempt keeps its key, as before); the time the punches were read (`pu-asof`).
- Notes, "Punch IN/OUT", the queue count and labels in en, hi and te; 44 px targets; the hidden file input keeps its hidden size (`hr-pages.css`): the one element still under 44 px in the measurement is that 1 px input, whose visible label is the 44 px target (the E2E target check leaves hidden inputs out).

## Acceptance checks (`e2e/att-pages.spec.js`, FR-43)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Punches = server | EMP | on | Last punches and next type = `GET /att/punches/context`; read time | Pass |
| Location allowed | EMP | on | "Inside the fence", accuracy 10 then 35 m read | Pass |
| Location declined | EMP | on | Permission withdrawn: the error said, the earlier reading dropped | Pass |
| Visit in address | EMP | on | `visit=1` kept on reload; "Write 5 more characters", then 1; punch disabled; dropped when unticked | Pass |
| Offline retry | EMP | on | Offline: QUEUED, 1 waiting; online: synced once, the newest punch is the one sent, the next type flips (server) | Pass |
| Duplicate punch | EMP (Bhanu) | on | The same key twice: one punch id | Pass |
| Three sizes | EMP | on | No overflow, 44 px, no axe | Pass |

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
