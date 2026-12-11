# P553 Permit Register

Route `/hse/permits`, W09 / M-HSE, List Report. Baseline `1a5802be0ebd2a514bdd45cada1f6258f23a09f7`. Implementation and regression tests `14577355f7a93ae6c5bee83031f9972eef736320`.

HSEE and CSUP can open the register with `hse.permit.view` and `ff.hse.p1902`. HSEE can export. CSUP can request a permit. The register now shows the request and export actions according to their respective permissions. The board link, permit record links, status and approval lifecycle use the existing routes. The request-only options, people and conflict lookups belong to the sibling request form.

The register uses the shared list’s URL state for search, sort, filters, page and page size. Saved views use the existing table settings. Returning from a permit record restores the matching page. Phone cards now identify the work and approval status alongside the permit state. The mobile menu opens in the scrollable document so its download buttons remain reachable.

The original standalone CSV ignored filters and limited the result to 100 permits. The module CSV now uses the same selection and sort as the register, exports every matching row in the viewer’s export scope, and retains its nine columns, BOM, filename and export audit. The menu uses the existing shared Excel and PDF export services. The CSV shortcut, menu and single-permit print retain their distinct file contracts. The two shared HSE download helpers were moved from HIRA with the same behavior. Its browser regression passed on all three devices.

| Chromium viewport | Baseline HSEE register | Updated HSEE register |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The browser fixtures cover an empty search, successful searches, download failure and retry, real CSV/XLSX/PDF downloads, record print, Back, saved view, phone filter-sheet focus, horizontal overflow, action height and menu and direct-URL access. A second fixture opens the last page with 27 records, selects a single record for export, and checks restored filter, sort and page. A view-only security supervisor has neither request nor export actions. PRM is denied and disabling the rollout removes the menu entry and blocks direct access.

The service regression uses 105 permits, of which 104 match. It checks the last four rows on page five, export order and row count, selection intersected with filters, and a user with company-wide view and project-limited export. The permit lifecycle covers worker evidence, issue, gas-test suspension, resumption and closure with handback. Incident and safety tests cover escalation, privacy and overdue action reporting.

On 11 December 2026, the requester approved the P553 desktop, tablet and phone layouts on behalf of the CLS/HSE owner. The separately named prompt contract, M-HSE contract, floorplan file and execution guide were unavailable in the checkout. The implementation follows the shared ListReport and the repository UI v3 standard.

Final tested revision `794c101e26ff948ec3756a50e28d21d4048e8431`. All six P553 browser cases passed across desktop, tablet and phone. The production build, TypeScript check, changed-file ESLint and all 32 HSE service tests passed. The related permit lifecycle, permit decisions, camp, ESG and HIRA browser scenarios also passed on all three viewports.

Earlier runs exposed an unreachable phone download button and a tablet export menu that overflowed horizontally. The register now lays out open menus within the document. A later tablet download received HTTP 429 because device fixtures reused a username. Each device now uses a distinct account and the final rerun passed with normal rate limits. The service export fixture was also corrected to use a permit type without an unseeded certification requirement.
