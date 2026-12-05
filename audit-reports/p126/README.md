# P126 Secure Messaging Policy

The registered route is `/admin/secure-messaging`. It requires `sec.policy.view`, and the company flag is `ff.msg.p0503`. The floorplan is Form. The template roles holding view are SYSADM, ITADM, DIR and AUD. Only SYSADM holds `sec.policy.edit`, and SYSADM and ITADM hold `sec.device.manage` for the Devices section. EMP holds none of these.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `4eb0d3d3`. The implementation commit is the one that adds this file.

## Hooks and services traced

- `useQuery(['sec','policy'])` → `secApi.policy` → `GET /api/v1/sec/policy` → `gov.policy.get`.
- Send → `secApi.propose(body, key)` → `POST /sec/policy/changes`. This route uses `idempotentRequired` and `parsePolicy`, then `gov.policy.propose`. It rejects a past date, refuses `enabled` before the licence review is approved, and returns 409 while a version is PENDING. Otherwise it opens the workflow for a second person.
- Export → `GET /sec/policy/export`. The server audits it.
- Devices → `secApi.all(user)` → `GET /sec/devices/all`. Revoking a device → `POST /sec/devices/:id/revoke`.

## Route behavior

**Baseline:**
- The form had `noValidate` and no checks of its own. Send was disabled until the reason held 5 characters, and nothing said why.
- Out-of-range values reached the server, and its errors appeared field by field with no summary and no focus.
- Each press made a new idempotency key. Send had no busy state.
- After a lost answer, a second press met "already waiting for approval" as a bare error.
- **Export** saved whatever came back, so on a failure the error body was saved as `secure-messaging-policy.json`.
- Viewers (ITADM, DIR, AUD) saw disabled fields with no reason.
- The device search sent one request per keystroke.

**Updated:**
- Every server limit is checked before sending:
  - the role codes
  - the five numeric ranges
  - at least one allowed disappearing time
  - a date that is today or later (IST)
  - a reason of at least 5 characters
- An error summary takes focus and lists the problems in form order. Each link moves focus to its field, and typed values stay.
- Send shows "Sending…" and is disabled while it runs.
- One idempotency key covers one change. Pressing again after a lost answer repeats the same request, the server answers once, and the page reports that version. Any edit starts a new key.
- On a 409, the page reloads the policy, shows the version that is waiting and keeps the typed values.
- With no connection, the page says the change was not sent and keeps the values.
- **Export** checks the answer. A failure shows the reason and **Try the export again**.
- Viewers are told that changing the policy needs `sec.policy.edit`.
- The device search waits until typing stops. The Revoke buttons name the device and person.

The request body, approval rule, audit and history are unchanged.

## Acceptance checks (`e2e/messaging-pages.spec.js`, "P126")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Open from the menu, three sizes | SYSADM `p126-sys` | on | No overflow, every target at least 44 px (checkboxes on 44 px rows), zero axe violations | Pass |
| Untouched draft | SYSADM | on | No request; the summary says "Reason: Give the reason" and takes focus | Pass |
| Negative validation (`P.M.`, 50 members) | SYSADM | on | Three links in form order, the link focuses the field, `50` kept, 0 requests | Pass |
| Limited connectivity (offline send) | SYSADM | on | "could not be sent", values kept | Pass |
| Duplicate action after a lost answer | SYSADM | on | The second press is answered once: "Version 1 was sent for approval", notice focused, exactly one PENDING version holding the typed value | Pass |
| Conflicting version (a second administrator with a stale page) | SYSADM `p126-sys2` | on | Summary says "already waiting for approval", the pending notice appears, values kept, history still has one version | Pass |
| Export failure, then retry | SYSADM | on | 503 message and **Try the export again**; the retry downloads a JSON file with `exportedAt`, `history` and `policy` | Pass |
| Second member, read-only | ITADM | on | Read-only note, no Send, Export enabled, Devices shown | Pass |
| Third member, read-only | AUD | on | Read-only note, no Devices | Pass |
| Non-member | EMP | on | Permission screen, no menu entry | Pass |
| Flag off | SYSADM | off | Gated route, no menu entry | Pass |

The existing AC-01/AC-05 scenario in `e2e/secure-messaging.spec.js` passes on desktop and phone, with the policy sent from the page and approved.

## For the module owner

Revoking a device still uses the browser's prompt for the reason. An in-page dialog is a separate accessibility change and needs its own plan. No new role access and no new business effect were added.

The brief, the part 05.03 records and the Form floorplan supplied the reference. Visual approval is pending a page-owner review.
