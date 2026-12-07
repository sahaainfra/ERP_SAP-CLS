# P201 Policy Rules Editor

The registered route is `/hr/attendance/policies/policy`, permission `att.policy.view` (DIR, HRMGR, PD, PM, CM, AUD, PAY), flag `ff.hr.p0704`. Floorplan Form. Source `PolicyEditorPage.jsx`.

Roles: HR makes, sends, withdraws, cancels, deletes and versions policies (`att.policy.*`); the director approves; project roles, payroll and audit read; others have no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p201-before-1280.png) | [After](p201-after-1280.png) |
| Tablet 768 × 1024 | [Before](p201-before-768.png) | [After](p201-after-768.png) |
| Phone 360 × 740 | [Before](p201-before-360.png) | [After](p201-after-360.png) |

Baseline at `d09ff34c` as HRMGR on the approved company policy (PO, version 1). No overflow, no axe finding at any size, before or after. Targets under 44 px: 1 at 1280, 1 at 768, 2 at 360 before; 0, 0 and 0 after. Findings: the back link under 44 px; the tab lost on reload (not in the address); no time read; the server's refusals in one line of dotted field names (`rules.late.countPerHalfDay: …`); a number out of range sent to the server; the action buttons (a component made inside the page) re-created at every render, so the reason box lost focus while typing; delete, withdraw and cancel could be pressed twice; tab names, example scenarios, marks and notes in English only.

## Hooks and services traced

- `useQuery([hr, policy, id])` → `GET /hr/att/policies/:id`; `[hr, shifts, active]` → `GET /hr/att/shifts/active`; `[hr, policy, id, compare]` → `GET /hr/att/policies/:id/compare`.
- `POST /hr/att/evaluate` (examples, 350 ms after a change), `POST /hr/att/policies`, `PATCH /hr/att/policies/:id`, `POST /hr/att/policies/:id/{submit,withdraw,cancel,amend}`, `DELETE /hr/att/policies/:id`; print `GET /hr/att/policies/:id/print`.

## Changes (no server change, no role or business effect)

- The tab in the address (`tab=`; a tab that does not exist opens Rules), kept on reload and on Back from another page; the time read (`pe-asof`).
- Exported `checkPolicy(v, isNew)`: a code of 2–20 allowed characters, a name of 2 characters, the date it takes effect, and each number in the range its field allows; every problem in a summary at the top (`pe-summary`), each line a link to its field, with the server's field refusals in the same summary under the field's own label; what was typed stays.
- Save, send, delete, withdraw, cancel and amend say they are working and cannot be pressed twice; delete asks first; the reason panel checks 5 characters on the page and shows the server's refusal inside it; the action bar is now a render function, so typing a reason keeps its focus.
- Tab names, the seven example scenarios, the marks (late, early, half day off, comp-off) and the notes in en, hi and te; 44 px targets (`hr-cls`).

## Acceptance checks (`e2e/att-pages.spec.js`, FR-41)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Opened from the menu | HRMGR | on | Attendance Policies is in the menu | Pass |
| Read time, India time | HRMGR | on | `pe-asof` reads "Read on dd-Mon-yyyy at hh:mm" | Pass |
| Approved is read-only | HRMGR | on | Name disabled, no Save | Pass |
| Tab in address | HRMGR | on | `tab=versions` kept on reload and on Back; Rules drops `tab=` | Pass |
| Overnight shift | HRMGR | on | NIGHT 21:00–06:00 made by the API; the 7 examples worked out by the server on it; "present", "half day off" | Pass |
| Summary first | HRMGR | on | Empty name and 99 late marks listed with "from 0 to 31"; focus on the summary; the link moves to the field; nothing sent; 99 kept | Pass |
| Limited connectivity | HRMGR | on | Offline save: the summary says so and the name stays; online save "Saved."; name and late marks = server | Pass |
| Delete asks | HRMGR | on | "Delete this draft?" answered no: nothing sent | Pass |
| Reader | PAY | on | Name disabled, no New version | Pass |
| Restricted role | EMP | on | No access, names `att.policy.view` | Pass |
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
