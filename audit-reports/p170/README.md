# P170 Partner 360

The registered route is `/admin/partners/partner`, permission `mdm.record.view`, flag `ff.mdm.p0604`. The floorplan is Overview page (Exception in the page audit). The source is `PartnerPage.jsx`.

Roles: PROCMGR keeps the partner and puts it on hold; a second PROCMGR and ACCMGR approve; DIR rules on blacklisting; SE reads with no actions.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p170-before-1280.png) | [After](p170-after-1280.png) |
| Tablet 768 × 1024 | [Before](p170-before-768.png) | [After](p170-after-768.png) |
| Phone 360 × 740 | [Before](p170-before-360.png) | [After](p170-after-360.png) |

The baseline was captured as PROCMGR on an active vendor with an insurance expiring in 10 days, Activity tab. No overflow and no axe finding. Findings:
- **Small targets:** the "← Business Partners" link 18 px; tabs and actions under 44 px at 768 and 1280.
- **Address:** the tab was read from `tab=` but not written, so a reload or Back returned to Details.
- **KPIs:** Activity tiles `1 GST registrations · 1 Bank accounts in use · 0 Documents expired · 1 Documents expiring soon · Free Payments` with no definition, no as-of time and no way to the rows they count; "0 expired" also for a partner with no document at all.
- **Order:** on a phone the decision figures (payments, documents) came after roles, constitution and PAN.
- **Reasons:** checked only by the browser's `minLength`, no summary; much hardcoded English.

## Hooks and services traced

- `useQuery` `["mdm","partner",id]` → `GET /mdm/partners/:id`; Activity `GET /mdm/partners/:id/summary`; Approvals `GET /workflow/instances/:id` per instance.
- `useRun` + `useQueryClient` invalidate after `partners.setStatus` (`POST …/status`, `rowVersion`), `partners.blacklist` (to the director), submit, GSTIN, bank, document and TDS actions.

## Changes (no server change, no role or business effect)

- The tab is written to the address (`replaceState`); reload and Back restore it.
- Payments and documents come first in the header; the documents figure links to the Documents tab. An as-of time is shown for the partner and for Activity.
- Activity tiles are computed from the partner's own rows (`figuresOf`) so each reconciles with its tab; each says what it counts and links to its rows. With no document that has an expiry, "No document with an expiry on file" is said instead of 0.
- Status and blacklist reasons are checked on the page (5, or 10 for blacklisting) with an error summary linking to the reason; nothing is sent while wrong.
- 44 px targets; tabs, details labels, document states, tiles and notes in en and hi.

Module invariant: document dates, GSTIN, bank masking and audit history are shown unchanged; no server change. CPWD PDF extraction is not this route's concern; see P165.

## Acceptance checks (`e2e/partner-pages.spec.js`, FR-10)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Decision first, as-of | PROCMGR | on | Header starts Payments, Documents; "As of" shown; "1 expired" | Pass |
| Drilldown reconciliation | PROCMGR | on | Documents figure → `tab=documents`, 1 Expired row; tiles expired 1, due 1, GST 1 = 1 row, banks 1 = 1 row | Pass |
| KPI definitions | PROCMGR | on | Each tile says what it counts | Pass |
| Tab in address | PROCMGR | on | `tab=activity` kept on reload; list → Back → Activity | Pass |
| No data vs zero | PROCMGR | on | Partner with no expiring document → said, not 0; GST 0 shown as 0 | Pass |
| Reason validation | PROCMGR | on | "no" → summary links to reason, kept; partner still ACTIVE; valid reason → Saved, On hold | Pass |
| Blacklist reason | PROCMGR | on | "bad work" → "at least 10 characters" | Pass |
| Restricted role | SE | on | Reads tiles; no Hold or Release | Pass |
| Three sizes, menu | PROCMGR | on | No overflow, 44 px, no axe violation; menu link present | Pass |

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation and the secret scan pass;
- unit tests `rate-analysis`, `mdm`, `partners`, `design-literals` and the i18n tests: 37 of 37 pass.

The visual baseline of `/admin/partners/partner` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Visual approval: pending.
