# P202 Policy Assignment

The registered route is `/hr/attendance/assignment`, permission `att.assignment.view` (DIR, HRMGR, PD, PM, CM, WSUP, AUD, PAY), flag `ff.hr.p0704`. Floorplan Form. Source `PolicyAssignmentPage.jsx`.

Roles: HR assigns (`att.assignment.edit`) and sets and closes periods; the director, project and site roles, payroll and audit read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p202-before-1280.png) | [After](p202-after-1280.png) |
| Tablet 768 × 1024 | [Before](p202-before-768.png) | [After](p202-after-768.png) |
| Phone 360 × 740 | [Before](p202-before-360.png) | [After](p202-after-360.png) |

Baseline at `d09ff34c` as HRMGR with the company default assigned (PO, GEN, Sunday off). No overflow, no axe finding at any size, before or after. Targets under 44 px: 8 at 1280, 8 at 768, 3 at 360 before; 0, 0 and 0 after. Findings: 8 targets under 44 px at 1280 (End today, Show, Set, the checks, the links under the page); "show ended" and "who gets what" lost on reload; the form sent with nothing chosen, its refusals in one line; End today and Close ended or closed at once with no question and could be pressed twice; the levels, "Closed up to" and the empty text in English only; no time read.

## Hooks and services traced

- `useQuery([hr, att-assign, ended])` → `GET /hr/att/assignments?includeEnded=`; `[hr, att-codes]`, `[hr, shifts, active]`, `[hr, att-cals]`, `[hr, att-period]`, `[hr, att-periods]`.
- `POST /hr/att/assignments`, `POST /hr/att/assignments/:id/end`, `GET /hr/att/resolve`, `PUT /hr/att/period`, `POST /hr/att/periods/:id/close`.

## Changes (no server change, no role or business effect)

- "Show ended" and the person and day of "Who gets what" in the address (`ended=1`, `emp=`, `on=`); a shared link shows the answer at once.
- Exported `checkAssignment(v)`: who it is for, a start, an end not before it, something to assign; a summary (`pa-summary`) with links and the server's refusals; what was typed stays; the period's start day (1–28) checked on the page.
- End today and Close ask first, say they are working and cannot be pressed twice; "Assignments: n · read on …" (`pa-asof`); levels, notes and the empty text in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/att-pages.spec.js`, FR-42)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | "Assignments: n" = `GET /hr/att/assignments`; company row 1 | Pass |
| Show ended in address | HRMGR | on | `ended=1` kept on reload, dropped when unticked | Pass |
| Who gets what in address | HRMGR | on | PO from Company default, GEN; `emp=` in the address; shown again on reload | Pass |
| Summary first | HRMGR | on | Site not chosen and nothing to assign listed; link focuses the site; nothing sent | Pass |
| End asks | HRMGR | on | "End the assignment for …" answered no: nothing sent | Pass |
| Period day checked | HRMGR | on | 31 → "from 1 to 28" | Pass |
| Assigned once | HRMGR | on | "Assigned."; one POST | Pass |
| Reader | AUD | on | The list and read time | Pass |
| Restricted role | EMP | on | No access, names `att.assignment.view` | Pass |
| Three sizes, menu | HRMGR | on | No overflow, 44 px, no axe | Pass |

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
