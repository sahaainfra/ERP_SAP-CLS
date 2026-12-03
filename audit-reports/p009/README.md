# P009 Company Settings

Implementation `4007f487` on `p009/company-settings` follows local P008 commit `32261c89`. The attachment specified no pinned SHA. The repository page audit identifies the floorplan as Form. The separate prompt contract, module contract, floorplan document and execution guide were unavailable.

## Route and acceptance

The configuration menu and direct route `/admin/company-settings` require `core.settings.view` and the company flag `ff.core.p0103`. SYSADM also holds `core.settings.configure` and can save. ACCMGR sees read-only fields. PM is denied. The flag-off fixture verifies the direct route and the menu.

The form uses the existing company-scoped GET and idempotency-keyed PUT at `/api/v1/core/company-settings`. It retains identity, address, GST registrations and formats, with a required reason for saves. A fresh company starts with INR, Asia/Kolkata, Indian numbering and an April financial year. The form has no export or approval action.

| Scenario | Verified outcome |
|---|---|
| Untouched or reason-only draft | Save stays disabled. A real change enables it. A successful create yields version 1, clears the reason and disables repeat submission. |
| Invalid PAN or GSTIN | Server validation identifies the failing field. The keyboard-focusable summary links to the visible GST row even when a preceding blank row was omitted from the payload. |
| Slow or failed save | While waiting, fields and Save are disabled and progress is announced. A failed write shows its correlation ID and retains the draft and reason for retry. A successful write followed by a failed read still displays the saved record. |
| Concurrent edit | A stale draft submits its original version. A conflict keeps the draft and reason. Explicit discard and reload displays the other editor's change. A subsequent trade-name edit preserves both the concurrent legal name and existing logo reference. |
| Server effects | API tests checked the audit reason and tax-identity redaction, one outbox event on creation, server permissions, and the company-local financial-year rule. Adjacent suites exercised event delivery, job retries and 100 parallel allocations producing 100 unique sequential numbers. |

## Browser evidence

Chromium used registered synthetic companies and the SYSADM shell for these captures. The action stays in document flow on touch devices. Tests checked a minimum 44 px save target, keyboard focus and page overflow.

| Viewport | Original defaults | Successful save | Version conflict |
|---|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [Saved](screens/desktop-saved.png) | [Conflict](screens/desktop-conflict.png) |
| Tablet 768 × 1024 touch | [Before](screens/before-tablet.png) | [Saved](screens/tablet-saved.png) | [Conflict](screens/tablet-conflict.png) |
| Phone 360 × 740 touch | [Before](screens/before-mobile.png) | [Saved](screens/mobile-saved.png) | [Conflict](screens/mobile-conflict.png) |

One preliminary phone run failed to render during a rebuild of the test assets. Verification used the completed production build and a fresh database. The requester approved the visual evidence on 2026-12-03. [Verification results](checks.txt)
