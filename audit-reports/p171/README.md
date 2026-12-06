# P171 Partner Registration

The registered route is `/admin/partners/new`, permission `mdm.partner.edit`, flag `ff.mdm.p0604`. The floorplan is Form (a five-step wizard; `?id=` edits a prospect). The source is `PartnerRegistrationPage.jsx`.

Roles: procurement (PROCMGR) is the master steward and registers partners; a second PROCMGR and the accounts manager approve (checker, on the worklist); a site engineer (SE) reads partners but may not register one.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p171-before-1280.png) | [After](p171-after-1280.png) |
| Tablet 768 × 1024 | [Before](p171-before-768.png) | [After](p171-after-768.png) |
| Phone 360 × 740 | [Before](p171-before-360.png) | [After](p171-after-360.png) |

The baseline was captured as PROCMGR after Next with nothing typed. No overflow and no axe finding. Findings:
- **Small targets:** 7 under 44 px at 1280 and 768 (the five step buttons 28 px).
- **Validation:** step 1 checked only name, constitution and roles, with one line "Fill in the legal name…" and no link; PAN, GSTIN, Udyam, CIN, PIN, mobile, e-mail, account and IFSC were checked only by the server, whose message listed raw paths (`gstins.0.gstin: …`) on whatever step was open.
- **Draft:** the empty form was written to this browser on first render, and a kept draft was filled in silently on the next visit.
- **Address:** the step was not in it. **Cancel** used `window.confirm`. A save sent again could not be told apart (a random key per request). Someone else's change to a prospect was a bare error. Hardcoded English (steps, review labels, hints, title).

## Hooks and services traced

- `usePageTitle`; `useQuery` for the states and TDS sections (06.02 lists) and, with `?id=`, `GET /mdm/partners/:id`.
- `POST /mdm/partners/check` (the duplicate check as the identity is typed).
- `POST /mdm/partners` (`acknowledgeDuplicates`, `submit`), `PUT /mdm/partners/:id` (`version`, 409 `VERSION_CONFLICT`), `POST /mdm/partners/:id/submit`; all idempotent (`idempotency-key`).

## Changes (no role access or business effect added)

- `checkStep` checks each step as the server does, using the shared Indian ID rules (`src/shared/forms/indian-ids.js`): PAN (required unless a government body), Udyam and its category, CIN, roles, regions; GSTIN shape and the partner's PAN inside, one per state, the registered address and its state, PIN; a contact's name, mobile and e-mail; account number, IFSC and name; TDS sections. An error summary links to each field (`f-gstins-0-gstin`); entries are kept. Send checks every step again and opens the first one with a problem; a server refusal opens the step of its first field.
- The step is in the address (`step=`).
- An untouched form keeps nothing; once something is typed it is kept, and on the next visit it is offered (**Resume** / **Start again**) instead of being filled in.
- **Cancel** asks in the page when there are entries; it leaves at once when there are none.
- A save is sent with one key per body: a lost answer is said, and sending again registers the partner once. Someone else's change to a prospect is said with **Load their version**.
- A masked PAN (an edit by someone who may not see it) is kept as it is.
- 44 px targets; steps, errors, hints, kinds of address and review labels in en and hi.

Module invariant (M-MDM): edition and effective dates, aliases, imported row identity and resource rate provenance are not touched by this route. CPWD PDF extraction is not this route's concern: schedules are already pasted or imported (P165).

## Acceptance checks (`e2e/partner-pages.spec.js`, FR-11)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Untouched draft | PROCMGR | on | Nothing kept; Cancel leaves without asking | Pass |
| Negative validation, step 1 | PROCMGR | on | Next with nothing → 4 links, focus moves (incl. Roles); PAN "ABC123" and Udyam "UDYAM-1" said, entries kept, step unchanged | Pass |
| Negative validation, step 2 | PROCMGR | on | GSTIN of another PAN, PIN "41", no address → said with links | Pass |
| Step in address, kept draft | PROCMGR | on | `step=gst`; reload → offered, not filled; Resume brings the GSTIN back | Pass |
| Steps 3 and 4 | PROCMGR | on | Mobile "12345", e-mail "vijay@", account "12", IFSC "SBI1" → said | Pass |
| Cancel asked | PROCMGR | on | With entries → asked; Keep editing keeps them | Pass |
| Valid submit, lost answer | PROCMGR | on | Answer cut after the server registered → said; Send again → one partner with that PAN; draft cleared | Pass |
| Duplicate | PROCMGR | on | Same PAN → the registered partner shown | Pass |
| Conflicting version | PROCMGR | on | Prospect changed by another manager → said; Load their version shows their trade name | Pass |
| Restricted role | SE | on | No access, names `mdm.partner.edit`; no form | Pass |
| Three sizes, menu | PROCMGR | on | No overflow, 44 px, no axe violation at 1280, 768, 360; menu link present | Pass |

The visual baseline of `/admin/partners/new` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `mdm`, `partners`, `rate-analysis`, `employees`, `hr-lifecycle-thread`, `attendance-register`, `attendance`, `design-literals` and the i18n tests: 103 of 103 pass;
- E2E on desktop and mobile: `partner-pages`, `hr-pages`, `partners`, `partners-screenshots`, `employees`, `employees-screenshots`, `gates-p0714`, `mdm` (30 passed; the three-size scenarios skip the mobile project by design).

Visual approval: pending.
