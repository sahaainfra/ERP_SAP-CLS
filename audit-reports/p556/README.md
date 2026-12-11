# P556 Incident Register

The W09 / M-HSE List Report at `/hse/incidents` was captured at baseline `4ec92e7de8cf77ccd9304d07ec34244a261a5090`. Both screenshot sets use the HSEE role, the enabled `ff.hse.p1903` rollout and the same two synthetic near misses.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

HSEE and CSUP hold `hse.incident.view` and can open the register. Both can report an incident. HSEE can export. CSUP sees reporting and reading actions. STOREMGR cannot open the register by URL or see its menu entry. Disabling the rollout blocks the register and removes its menu entry.

The table now supplies the registered site, type and incident date columns. Phone cards show severity, incident state and closure approval. The shared list keeps the search, filter, sort and page in the URL. The stats above the list retain their existing year-to-date calculation. Opening an incident still leads to its investigation, evidence, actions, approvals and record PDF. The action owner and authorized investigator can complete an open action.

The baseline CSV discarded the list query and read at most 100 records. The repaired CSV retains its eight columns, UTF-8 BOM, filename and audit while applying the current search, filters, sort and authorized rows across pages. Menu downloads use the existing spreadsheet and PDF services. Selected exports intersect the chosen IDs with both the list filters and the caller's view and export scopes. Export queries read only registered list columns. Person names, investigation statements, evidence and location capture are outside those columns.

The named prompt contract, module contract, standalone list floorplan and execution guide were unavailable in the checkout. The work used the shared ListReport and repository UI v3 design and mobile standard. On 11 December 2026, the requester approved the P556 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation and regression tests are in `bc6848f349692e0673d108f86e8ef90f91bf1814`. The fixtures exercise an empty search, saved views, keyboard focus returning from the phone filter sheet, a 44-pixel export control, horizontal overflow, interrupted download and retry, actual CSV/XLSX/PDF files, and single-record printing. A 27-incident register checks the selected export and restores the last page after Back. The service regression checks the last four of 104 matches, exact CSV headers and labels, exclusion of a selected nonmatching incident, and a company-wide viewer whose export permission covers one project. The first run exposed a missing export row-count header. The route now sends the count returned by the export service.

All six register cases passed on the committed implementation. The incident lifecycle and camp browser scenarios also passed at each viewport. All 30 service tests passed across the incident, camp, permit, mobile capture and safety suites. The production build, typecheck and changed-file ESLint passed.
