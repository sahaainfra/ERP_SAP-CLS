# P142 Data Quality Rules & Stewards

The registered route is `/admin/master-data/quality`, permission `mdm.governance.view`, flag `ff.mdm.p0601`. The floorplan is Form. A proposal needs `mdm.config.edit` (SYSADM). An IT administrator or the director approves it in the workflow inbox. The acceptance roles are master steward and checker.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p142-before-1280.png) | [After](p142-after-1280.png) |
| Tablet 768 × 1024 | [Before](p142-before-768.png) | [After](p142-after-768.png) |
| Phone 360 × 740 | [Before](p142-before-360.png) | [After](p142-after-360.png) |

- **Baseline:** taken at `e907b4bf`, in the read-only view.
- **After:** the proposal with three wrong values and its error summary. The draft rules table scrolls inside its region on a tablet.
- **More captures** from the spec: the view (`p142-after-view-*`) and the IT administrator's read-only view (`p142-after-readonly-*`).

## Hooks and services traced

- **`GET /mdm/config`** returns:
  - `version`, `rules`, `stewards` and `history`;
  - `pending` (rules and stewards waiting for approval);
  - `canEdit`, `formats` and `types`.
- **`GET /mdm/config/export`** returns `master-data-rules.json`.
- **`POST /mdm/config`** (`idempotentRequired`, returns 202) validates through `parseConfig`:
  - the reason must be at least 10 characters;
  - there must be 1–100 stewards;
  - an unknown field or format → 400 `rules`;
  - an unknown user, or a master with no steward → 422 `stewards`;
  - a proposal already pending → 409.
- **Client changes** in `src/client/modules/mdm/api.js`: `propose(body, key)`, `keyMaker()` and `download()`.

## Baseline findings

- **Errors:** one line of text. A bad number of days or an empty steward reached the server, and nothing pointed to the row.
- **Keys and drafts:** each press sent a fresh idempotency key. Cancel dropped a changed draft without asking.
- **Status:** no as-of time and no offline or failed-refresh state. A refresh error replaced the page.
- **Other:** no export on the page. The per-master totals were not a list.

## Changes

- **Client checks** (`check()`, exported):
  - a "not reviewed for" rule needs a whole number of days, 1 or more;
  - a format rule needs a format;
  - each steward needs a user name, and the same person cannot be listed twice for one master;
  - every master needs a steward;
  - the reason needs at least 10 characters.
- **Error summary:** gets focus and links to the row or field. Each row's controls carry row-numbered labels. Invalid rows are highlighted.
- **Server refusals** are linked the same way:
  - a network failure says "No answer arrived" and keeps the draft;
  - a 409 reloads the configuration.
- **One key per body:** pressing again after a lost answer sends one proposal.
- **Cancel:** a changed draft asks on the page (discard or keep editing). An untouched draft closes at once.
- **Status line:** scope (may propose / view only), then as-of time in IST, offline, or failed refresh with **Try again**. The last data stays on screen.
- **Totals:** each master's records, scores below 70 and stale records, as a `<dl>`.
- **Export:** **Export N rules and M stewards (JSON)**. A failure is shown on the page.
- **Read-only:** a viewer sees a read-only note; while a proposal waits, a note says so.
- **Layout:** 44 px targets. Words in the tables are no longer broken letter by letter. English and Hindi text.

## Acceptance checks (`e2e/master-data-pages.spec.js`, "P142")

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| View, three sizes | SYSADM `p142-sys` | on | Totals and as-of shown; no overflow, 44 px targets, zero axe issues | Pass |
| Export | SYSADM | on | `master-data-rules.json` holds the steward | Pass |
| Untouched draft | SYSADM | on | Cancel closes without asking | Pass |
| Negative validation | SYSADM | on | Days `0`, empty steward and short reason → summary focused; values kept | Pass |
| Changed draft | SYSADM | on | Cancel asks; **Keep editing** keeps the values | Pass |
| Server refusal | SYSADM | on | Unknown steward is linked in the summary | Pass |
| Lost answer | SYSADM | on | "No answer arrived"; pressing again → one pending proposal with the new steward | Pass |
| Duplicate action | SYSADM | on | While pending: no **Propose**, a wait note; a second `POST` → 409 | Pass |
| Restricted role (checker) | ITADM `p142-it` | on | Read-only note, no **Propose**; three sizes clean | Pass |
| Menu entry and direct link | SYSADM | on | Menu link present; the address opens the page | Pass |

`e2e/mdm.spec.js` (edit → add steward → send → "sent for approval") passes unchanged.

## For the module owner

- The export holds the live rules and stewards only. A pending proposal is not included.
