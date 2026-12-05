# P112 Signature Register

The W02 / M-ENG route is `/admin/signatures`. The pinned baseline was `2aed05ba01a9a752c80cd990ca560bf0e77451f8`. The implementation is `7fcb2adf6e197321026a585ce014d11c2b299337`. The tablet regression is `10294879152b3372e468a1c41f61d175a1cd926d`.

| Chromium viewport | Role and flag | Expected result | Evidence |
| --- | --- | --- | --- |
| 1280 × 800 | AUD, ff.eng.p0412 on | Inline filters, signed purchase order, method totals, document link and three exports. | [Before](before-1280.png) · [After](after-1280.png) |
| 768 × 1024 | AUD, flag on | Inline filters and labeled, keyboard-focusable results region fit the tablet shell. | [Before](before-768.png) · [After](after-768.png) |
| 360 × 740 | AUD, flag on | Filters open in a modal sheet. Done restores focus and the results fit the phone shell. | [Before](before-360.png) · [After](after-360.png) |

The page audit identifies this route as a List report exception. The signature service returns offset, limit and total. The route retains its table, phone presentation and generated-document links, and reuses the existing list URL and filter-sheet controls. Filtering, sorting and pagination now survive a document drill-down and Back. Failed exports can be retried, and the page explains the server's 100-record limit when it applies. English and Hindi strings cover the new messages.

## Acceptance

- Company-scoped synthetic purchase orders are generated and signed through the API. The auditor can enter from the role shell and open a direct link. EMP is denied and has no menu entry. Switching the company flag off blocks SYSADM access and removes the entry.
- AUD can filter and export. SYSADM can revoke a signed record with a reason, and the public verification result reflects the revocation. A combined AUD and PM fixture can open the register and add or remove its own picture. The settings maker can submit a reason and follow the approval link. Active settings remain in force until approval.
- Filters and totals match the signed fixtures. An out-of-range page returns to the last available page. CSV, PDF and XLSX use the server's filter contract and omit list-only sort and page parameters. The CSV fixture includes the matching order and excludes the other order. A failed download and a sustained 503 on the list both recover through the UI.
- The 101-signature fixture checks a 100-row first page, a one-row last page, Back on the last page and a 100-row CSV. Export continues to use the server's newest-first order, scope checks, columns and audit writer.

The separate prompt contract, module contract and execution guide were unavailable in the checkout. The attached brief, the route entry in the UI V3 page audit and the checked-in list floorplan guided this run. The next dependency is design-owner review of the three viewport captures. The visual score is pending.

## Verification

The three viewport checks passed. Each populated register fit its viewport, the export control measured at least 44 CSS pixels tall and the automated axe scan found zero WCAG 2/2.1 A/AA violations within the register.

The production build, TypeScript check, changed-file ESLint and route registry check passed. All 44 Node tests passed across signatures, signature scope, documents, engineering pack 37, the workflow engine and inbox, Excel and import scope. These include returned-document resubmission, delegation, signing retries, settings approval, public verification and row-level import validation.

The initial browser tests exposed two fixture assumptions. The phone menu renders links when its drawer opens, and the API client automatically retries transient read errors. The regression tests now open the drawer and hold the simulated outage until manual recovery. An intermediate engineering-suite run used an alternate database while its fixture wrote to the standard database. The combined acceptance run uses the standard database.

The final Chromium run of the signature, document and engineering specs passed 19 tests with zero failures. Playwright skipped the duplicate mobile-project invocation of the tablet-only test. That test ran at 768 × 1024 in the desktop project.
