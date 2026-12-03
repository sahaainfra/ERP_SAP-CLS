# P005 Security Settings

**Route** `/admin/security/settings` · **Permission** `core.routes.view` · **Flag** `ff.iam.p0207`

P005 is stacked on the local P004 review branch at `19559df6`. The attachment did not give a pinned SHA. The scoped diff is `git diff 19559df6 2caa277d`. The separate prompt contract, module contract, floorplan and execution guide were unavailable. This handover follows the repository's form conventions, page audit and W02 evidence.

| Before | Verified behavior |
|---|---|
| JSON parsing alone could replace the draft with an incomplete settings object. Each keystroke in the CORS textarea stripped trailing newlines. | A valid export imports into the draft. An incomplete file displays an error and leaves the draft intact. The textarea keeps line breaks while the submitted value contains the same normalized origin list. |
| Server validation paths used the full payload path, while several form controls used only the final segment. | Shared schema validation and the focused error summary identify invalid fields. A temporary 503, including its correlation ID, leaves the exact editable values and reason in place. |
| The form could send a request with settings identical to those already in effect. | An untouched draft gives feedback without a network write. Successful submission clears the draft, focuses confirmation and displays the effective settings while the request is pending. The pending request disables a duplicate submit. |

## Approval and role checks

- `ITADM` follows the Technical Console entry, reviews and exports the draft JSON, then submits it. The effective settings stay at their previous version pending approval.
- `SYSADM` can read the page with the flag on and approve independently through the existing change-request contract. The approval updates the version and records the setting diff and `core.security.settings_changed` in the audit and outbox. The maker cannot approve the same request. The API rejects a second open request with 409.
- `PM` lacks the menu entry and direct access. With the company flag off, `SYSADM` sees the disabled-route state and the menu entry disappears.
- The page exports settings JSON and keeps secret values out of the form and export. Numbering, financial-year changes and job retries have no action on this route.

## Browser evidence

| Profile | Chromium viewport | Before | Retry and pending states |
|---|---|---|---|
| Desktop | 1280 × 800 | [Before](screens/before-desktop.png) | [Retry](screens/desktop-retry.png) · [Pending](screens/desktop-pending.png) |
| Tablet | 768 × 1024, touch | [Before](screens/before-tablet.png) | [Retry](screens/tablet-retry.png) · [Pending](screens/tablet-pending.png) |
| Phone | 360 × 740, touch | [Before](screens/before-mobile.png) | [Retry](screens/mobile-retry.png) · [Pending](screens/mobile-pending.png) |

The phone actions stay in normal document flow. Submit measured at least 44 px, the page had no horizontal overflow, and focus moved to validation errors and the successful submission message. Data came from disposable companies and SQLite databases under /tmp. The requester approved the P005 visual evidence on 2026-12-03 in this conversation. Revert `2caa277d` to roll back the route change.

The final pass covered 34 unit/API checks, nine Security Settings browser scenarios across all three viewports, and 28 About and Architecture browser checks on desktop and phone. The production build, TypeScript, scoped lint and all 5,327 route declarations passed. The initial tablet approval fixture reused the phone's threshold against a shared settings record. The final fixture gives each profile its own threshold. [Check results](checks.txt)
