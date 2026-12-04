# P049 · Advanced Search

At baseline `60f45cf10e16c0d6925d3fc793a91b8235e0c115`, the Export CSV action stayed enabled while the export was in progress on all three devices. A failed export had no recovery message. Implementation `9853ff881e07237f7883a461e12c32b4d1793cac` prevents duplicate downloads, reports progress and errors, and lets the user retry. A changed search cancels its pending export. The audit receives the filters used to start the export and its actual record count.

## Scope and expected outcomes

The W03 form at `/search` is available to signed-in staff and field users under `ff.ui.p0308`. The registry has no additional route permission. The search service selects authorized entity types and scopes results, group counts and opening records to the actor. The Advanced Search menu and direct link were exercised in the field shell (SE). The company flag gates both. Search Administration has separate permissions.

| Interaction | Acceptance evidence |
| --- | --- |
| Initial form and valid search | The untouched search has no export. A project manager finds the indexed synthetic Orchard Road project from a deep link. The search suite covers grouped and paged results, project and status filters, opening a result and returning with Back. |
| Date validation and interrupted reads | A reversed range shows an inline alert. The search and both dates remain editable. Correcting the range and retrying after a 503 uses the same inputs and returns the expected empty state. |
| Export | A deferred request disables Export CSV. A 503 displays the server error. Retrying produces one six-column CSV whose bytes match the company-scoped API row. The audit records one row and the confirmed query. The existing export requests up to 20 pages of 100 rows within the search service's result limit. |
| Saved filters | A rejected save retains the name in the open dialog. A delete conflict reports its correlation ID and refreshes the saved views. The user can retry. Existing coverage verifies applying a saved filter. |
| Access and navigation | Changing the company in the same browser removes the previous company's matching project and disables export. Service tests verify a project-restricted user cannot find, count or open another project's records. |

## Browser captures

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone · 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

The populated PM captures use the same synthetic project. Form actions use the shared minimum touch-target token. At all three widths the repository's light, dark and high-contrast reference comparisons exceeded the 1% tolerance on both the baseline and candidate. Page-owner visual approval is pending.

The supplied brief, the W03 form floorplan evidence, and the [03.08 search completion record](../../docs/erp/COMPLETION/03.08.md) informed this change. Standalone prompt, M-UI and execution-guide documents could not be located in the checkout.

**Verification results.** All nine route cases, 24 search, permission and device tests, and 37 related accessibility, offline, shell and search browser checks passed. The duplicate mobile crawl was skipped by design. The production build, type check, targeted ESLint and 5,327 route declarations passed.
