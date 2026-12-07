# P235 Certifications & Licences

The registered route is `/training/certifications`, permission `hr.cert.view` (DIR, HRMGR, PM, CM, SE, WSUP, AUD, HSEE), flag `ff.hr.p0710`. Floorplan List report (with the certificate form). Source `src/client/modules/hr/CertificationsPage.jsx`.

Roles: HR and safety record, verify and revoke certificates; others with `hr.cert.view` read; employees record their own from My Training (P238) and have no access here.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](p235-before-1280.png) | [After](p235-after-1280.png) |
| Tablet 768 × 1024 | [Before](p235-before-768.png) | [After](p235-after-768.png) |
| Phone 360 × 740 | [Before](p235-before-360.png) | [After](p235-after-360.png) |

Baseline at `c10971f1` as HRMGR with Asha's verified working-at-height card and Bhanu's expired operator licence. Before, the page did not take part in the area's 44 px rules (`hr-cls`), so its buttons and links were under 44 px. After, the E2E checks every target and runs axe at the three sizes: none under 44 px, no overflow. Findings: the list's search, sort and page and the open form lost on reload; the row menu clipped by its cell (Revoke could not be reached); the revocation's reason in a browser prompt; a delete with no question; the form sent unchecked; no read time.

## Hooks and services traced

- `ListReport` → `GET /hr/training/certs` (rows, `meta.total`); cert types `GET /hr/training/cert-types`.
- `POST /hr/training/certs`, `POST /hr/training/certs/:id/{verify,revoke}`, `DELETE /hr/training/certs/:id`.

## Changes (no role or business effect)

- The list in address mode (search, sort, page, filters) and the open new-certificate form (`new=1`), kept on reload.
- The row menu no longer clipped (`.lr-table td:has(> .lr-rowmenu) { overflow: visible }`); revoking asks its reason on the page (`cr-reason-form`); deleting asks first; one busy flag per action.
- Certificate form: exported `checkCert` (person, type, number, dates in order); a summary (`cf-summary`) linked to each field (`cf-f-*`) with the server's refusals; closing with something typed asks first; texts in en, hi and te; 44 px targets.

## Acceptance checks (`e2e/trn-pages.spec.js`, FR-75)

| Case | Role | Flag | Expected | Result |
| --- | --- | --- | --- | --- |
| Count = server | HRMGR | on | Count = `meta.total` | Pass |
| Search and form in address | HRMGR | on | `q=`, `new=1` kept on reload | Pass |
| Summary first | HRMGR | on | Missing fields listed; nothing sent | Pass |
| Revoke reason | HRMGR | on | Too short: said; valid: revoked | Pass |
| Delete asks | HRMGR | on | Dismissed: nothing sent | Pass |
| Restricted role | EMP | on | No access, names `hr.cert.view` | Pass |
| Three sizes | HRMGR | on | No overflow, 44 px, no axe | Pass |

Timezone: every date, time and "Read on … at …" on the page is India time (`Asia/Kolkata`); the E2E checks the read time's form.

Module invariants covered by `e2e/trn-pages.spec.js` (all through the server's own routes, rules unchanged): approver separation (the KPI created by one HR user is activated by another; a letter is approved before HR issues it, FR-71; readers see the calendar, the matrix and the compliance without actions, FR-73/FR-76/FR-77); own data only (an employee sees their own letters, training and performance, and their own row of the skill matrix is not offered for an assessment, FR-76); totals equal to the server's (calendar, seats, certificate count, matrix totals, compliance figures, KPI score); a change made meanwhile refused (a session move sends its `version`, FR-73); timezone (India time read stamps on every page, session times and history in India time). Not exercised by these pages: the review approval chain and the performance letter (P241 onwards, `e2e/performance.spec.js` AC-01), the QR sign-in through the phone camera (only the code, FR-78).

Other checks (same run for P231–P240):
- eslint, the typecheck, the design-literal ratchet (1 026 lengths, baseline 1 030; no file worse), the page audit (`--check` up to date), the i18n coverage (`--check`: Hindi 100 %, Telugu ratchet held, Telugu now complete for `trn` and `prf`), hard-coded text (785, unchanged), E2E isolation (0 shared writers; the audit now recognises the `trnSeed` fixture) and the secret scan pass;
- unit tests `training` (with the new "an employee lists certificate types and records their own" case), `ess`, `performance`, `ui-v3`, `telugu-pack59` and the i18n tests: 39 of 39 pass (the full unit suite was not run here: it takes over 25 minutes; CI runs it);
- E2E `trn-pages` (FR-71 to FR-80): 10 passed on desktop, skipped on mobile by design (each scenario checks the three sizes itself);
- E2E regression: `training`, `performance` and `ess` on desktop (3 passed) and mobile (3 passed); `hr-pages`, `hr-deploy-pages`, `hr-recruit-pages`, `att-pages`, `leave-pages`, `labour-pages`, `partner-pages` and `item-rate-pages` on desktop (70 passed) — they share `hr-pages.css` and the list report's row menu;
- the visual baselines of the ten routes: 33 light, dark and high-contrast images regenerated (their no-access state had been recorded under another role and wrapped differently), then the re-run passes.
- Seed: `e2e/hr-seed.js` `trnSeed` (the leave company with a safety engineer; letters of Asha and Bhanu; courses, certificate types and skills; an approved session with two nominees and a draft; Asha's verified card and Bhanu's expired licence; Asha assessed in Shuttering; the KPI "Tasks on time", the cycle opened and last month computed).

Commit: `a7449b7d`. Visual approval: pending (no approved page-and-device pair recorded; CLS floorplan defaults). Next dependency: P241 onwards.
