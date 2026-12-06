# P172 Partner Approvals & Bank Changes

The registered route is `/admin/partners/approvals`, permission `mdm.partner.queue`, flag `ff.mdm.p0604`. The floorplan is List report (Exception in the page audit: one unpaged worklist). The source is `PartnerApprovalsPage.jsx`.

Roles: procurement (PROCMGR, steward) and the accounts manager (checker) work the list; what waits for the person comes first and is decided in My Approvals; a site engineer (SE) has no access.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p172-before-1280.png) | [After](p172-after-1280.png) |
| Tablet 768 × 1024 | [Before](p172-before-768.png) | [After](p172-after-768.png) |
| Phone 360 × 740 | [Before](p172-before-360.png) | [After](p172-after-360.png) |

The baseline was captured as the second PROCMGR with a registration to decide and an insurance expiring in 10 days. No overflow and no axe finding. Findings:
- **Small targets:** 11 under 44 px at 1280 and 768 (kind buttons 28 px, partner links 17 px).
- **Counts:** a kind was fetched alone, so the other kinds' counts vanished and "Everything" had none; a kind with no rows showed no count.
- **Address:** `kind` was read but not written, so a reload or Back from a partner returned to Everything.
- **No totals or time:** how many are shown and when the list was read were not said; a failed refresh replaced the rows with an error.
- **Empty kind:** "Nothing waits" even when other kinds had rows. Kinds as `role="tab"` without panels; hardcoded English labels.

## Hooks and services traced

- `usePageTitle`; `useQuery` `["mdm","partners","queue"]` → `GET /mdm/partners/queue[?kind=]` (`mdm.partner.queue`): `{rows, counts}`, rows with `kind`, `ageHours`, `tone` (48/96-hour SLA), `mine` (an open workflow task of the person), ordered mine first then oldest; refreshed every 60 s.
- Row actions only navigate: the partner (`tab=documents|banks`) or `/approvals` (decided in My Approvals). No server action on this page.

## Changes (no server change, no role or business effect)

- The worklist is read once; the kind and **Only what waits for me** narrow it on the page. Each kind's count is the number of its rows, and the counts add up to Everything.
- `kind` and `mine=1` are in the address; a reload, a link or Back from a partner opens the same view.
- "N shown of M waiting · read at …", a **Refresh** button with progress, and a failed refresh keeps the rows with **Try again**.
- An empty kind says so, with **Show everything**; an empty worklist keeps its own text.
- Kinds are pressed buttons; on a phone the rows are labelled cards. 44 px targets; labels in en and hi.

No export exists on this route; none was added.

Module invariant (M-MDM): edition and effective dates, aliases, imported row identity and resource rate provenance are not touched by this route. CPWD PDF extraction is not this route's concern: schedules are already pasted or imported (P165).

## Acceptance checks (`e2e/partner-pages.spec.js`, FR-12)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Server match | PROCMGR (2nd) | on | Rows = `GET /mdm/partners/queue`; each kind's count = its rows; counts add up; summary "N shown of N" | Pass |
| Kind in address | PROCMGR | on | Expiring documents → `kind=DOCUMENT`; rows = `?kind=DOCUMENT` of the server | Pass |
| Reload, Back | PROCMGR | on | Reload keeps the kind; open the partner (`tab=documents`) → Back → same rows | Pass |
| Waits for me | PROCMGR | on | `mine=1` → only rows with Decide | Pass |
| Empty kind | PROCMGR | on | Blacklisting → "Nothing here"; Show everything → all rows | Pass |
| Stale data | PROCMGR | on | Refresh refused → banner, rows kept; Try again → banner gone | Pass |
| Phone | PROCMGR | on | 360 px: labelled cards, no overflow | Pass |
| Restricted role | SE | on | No access, names `mdm.partner.queue` | Pass |
| Three sizes, menu | PROCMGR | on | No overflow, 44 px, no axe violation; menu link present | Pass |

The visual baseline of `/admin/partners/approvals` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation (0 shared writers) and the secret scan pass;
- unit tests `mdm`, `partners`, `rate-analysis`, `employees`, `hr-lifecycle-thread`, `attendance-register`, `attendance`, `design-literals` and the i18n tests: 103 of 103 pass;
- E2E on desktop and mobile: `partner-pages`, `hr-pages`, `partners`, `partners-screenshots`, `employees`, `employees-screenshots`, `gates-p0714`, `mdm` (30 passed; the three-size scenarios skip the mobile project by design).

Visual approval: pending.
