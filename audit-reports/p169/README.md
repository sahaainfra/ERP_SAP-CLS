# P169 Business Partners

The registered route is `/admin/partners`, permission `mdm.record.view`, flag `ff.mdm.p0604`. The floorplan is List report (the platform `ListReport`, list `mdm.partners`). The source is `BusinessPartnersPage.jsx`.

Roles: procurement (PROCMGR) registers partners (steward); a second PROCMGR and the accounts manager approve; the director rules on blacklisting; a site engineer (SE) reads with the PAN masked and no New partner.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p169-before-1280.png) | [After](p169-after-1280.png) |
| Tablet 768 × 1024 | [Before](p169-before-768.png) | [After](p169-after-768.png) |
| Phone 360 × 740 | [Before](p169-before-360.png) | [After](p169-after-360.png) |

The baseline was captured as PROCMGR with two active partners and one prospect, role filter Vendor. No overflow and no axe finding. Findings:
- **Small targets:** 53 controls under 44 px at 1280 and 768 (List Report buttons 28 px, column arrows 33 × 28), 26 on a phone.
- **Address:** after a role filter it stayed `/admin/partners`; the category was never in it; the list's search, sort and page were not either, so Back from a partner lost the list.
- **Expiry window:** "within 30 days" without its last day; the window's end was computed from the browser clock.
- **Empty:** a filtered empty list said "No partner here" as for an empty register; 'New partner' and the empty texts were hardcoded English.
- **Phone:** the quick filters always took the first screen.

## Hooks and services traced

- `usePageTitle`, `useSession` (`mdm.partner.edit` for New partner).
- `ListReport` → `GET /ui/lists/mdm.partners` (columns), `GET /mdm/partners/register?q&sort&page&pageSize&filter[..]` (`partnerList`, `mdm.record.view`, PAN `sensitive`), export `GET /mdm/partners/register/export` (list export, PAN hidden outside finance), saved views and preferences.
- Quick filters are context filters: `roles contains`, `categories contains`, `nextExpiry lte`.

## Changes (no server change, no role or business effect)

- `address` on the ListReport: search, sort, page, size and filters in the address; the quick filters `role`, `category`, `expiring=1` too. A new quick filter starts at page 1. Back from a partner opens the same list.
- The expiry window is today in India + 30 days, that day included, said with its date.
- What the quick filters narrow is said in one line with **Clear**; a filtered empty list says "No partner matches".
- On a phone the quick filters fold into a sheet that says what they narrow.
- 44 px for the page's and the List Report's controls on this page. Text in en and hi.

Module invariant: partner codes, roles, categories and document dates are shown and exported unchanged; no server change. CPWD PDF extraction (from the brief's module invariant) is not this route's concern; see P165.

## Acceptance checks (`e2e/partner-pages.spec.js`, FR-09)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Direct link, page | PROCMGR | on | `?page=2` → "29 business partners, page 2 of 2", 4 rows, as the API | Pass |
| Role, category, search | PROCMGR | on | Vendor → `role=VENDOR`, page 1, count as the API; STEEL → 1; "Bhavani" → `q=`, count as the API | Pass |
| Export scope | PROCMGR | on | CSV holds the 26 matching rows of both pages, no other partner | Pass |
| Back | PROCMGR | on | Transporter + "Kaveri" → open → Back → same filters and row | Pass |
| Date boundary | PROCMGR | on | `expiring=1`: document ending day 30 in, day 31 out; count as the API; date said | Pass |
| Reload | PROCMGR | on | Filter kept | Pass |
| Empty | PROCMGR | on | `category=NOSUCH` → "No partner matches"; Clear → all 29 | Pass |
| Phone sheet | PROCMGR | on | 360 px: sheet folded, heading says Vendor; opens on tap; no overflow | Pass |
| Restricted role | SE | on | Reads the row; no New partner | Pass |
| Three sizes, menu | PROCMGR | on | No overflow, 44 px, no axe violation; menu link present | Pass |

Other checks:
- eslint, the typecheck and i18n coverage pass;
- the design-literal ratchet, the page audit, E2E isolation and the secret scan pass;
- unit tests `rate-analysis`, `mdm`, `partners`, `design-literals` and the i18n tests: 37 of 37 pass.

The visual baseline of `/admin/partners` (9 images) was regenerated. It shows the no-access state, because the visual suite signs in as SUPADM; the old images were the same state taken as SYSADM, so they were stale before this change.

Existing checks still pass on desktop and mobile: `partners.spec.js`, `partners-screenshots.spec.js`.

Visual approval: pending.
