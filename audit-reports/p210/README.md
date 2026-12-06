# P210 Regularisation Request

The registered route is `/att/regularisation`, permission `hr.regularisation.create` (HRMGR, PM, CM, SE, WSUP, EMP), flag `ff.hr.p0706`. Floorplan Report (form and own requests). Source `RegularisationRequestPage.jsx (with RequestForm.jsx)`.

Roles: A person asks for themself; a supervisor or HR names the employee; the supervisor or project manager approves (HR for the fourth of a month); nobody approves their own; a reader may not raise one.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p210-before-1280.png) | [After](p210-after-1280.png) |
| Tablet 768 × 1024 | [Before](p210-before-768.png) | [After](p210-after-768.png) |
| Phone 360 × 740 | [Before](p210-before-360.png) | [After](p210-after-360.png) |

Baseline at `d09ff34c` as EMP (Asha) with one regularisation sent. No overflow, no axe finding at any size, before or after. Targets under 44 px: 4 at 1280, 4 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: 4 targets under 44 px at 1280 (Print, the links under the page); nothing checked before sending (a future day, no times, an out before the in, a short reason only refused by the server, in one line); withdraw used a browser prompt (a short reason dropped silently); delete without asking; actions could be pressed twice; notes in English only; no time read.

## Hooks and services traced

- `useQuery([hr, me])` → `GET /hr/employees/me`; `[hr, regs, kind]` → `GET /hr/regularisations?pageSize=25`; `useSession()`.
- `POST /hr/regularisations` (with `submit`), `POST /hr/regularisations/:id/{submit,withdraw}`, `DELETE /hr/regularisations/:id`; print `GET /hr/regularisations/:id/print`.

## Changes (no server change, no role or business effect)

- Exported `checkRequest(kind, form, {others, today})`: the employee when one is named, the day (not later than today for a correction), a reason of 5 characters, an in or out time with the out after the in (overtime: 0.25–12 hours); a summary (`rq-summary`) with links and the server's refusals, a locked day included; what was typed stays.
- Withdraw asks for its reason in a panel on the page (`rq-withdraw-form`); delete asks first; actions say they are working and cannot be pressed twice; the time the requests were read (`rq-asof`).
- Notes and row labels in en, hi and te; 44 px targets. The same form serves Overtime Request and Manual Attendance Entry, which gain the same checks.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-50)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Requests = server | EMP | on | Rows = `GET /hr/regularisations`; read time; the person named | Pass |
| Summary first | EMP | on | Future day, no times and no reason listed; focus on the summary; nothing sent | Pass |
| Out before in | EMP | on | "after the in time"; the link moves to Out; reason kept; nothing sent | Pass |
| Sent once | EMP | on | "was sent for approval"; rows + 1; one POST | Pass |
| Withdraw on the page | EMP | on | "no" → "at least 5 characters", nothing sent; then "was withdrawn" | Pass |
| Locked period | EMP | on | "locked" in the summary, values kept; with arrears ticked: sent, the row says arrears | Pass |
| Approver separation | EMP | on | `GET /att/approvals` → 403 | Pass |
| Reader may not raise | AUD | on | `POST /hr/regularisations` → 403 | Pass |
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
