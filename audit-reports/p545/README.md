# P545 JSA Builder acceptance

Tested `/hse/jsa` in Chromium on local branch `p545-hse-jsa`. The original checkout was `6a78e77f`. The implementation is at `0c546a28`.

| HSEE viewport | Original register | Updated register | Expected result and outcome |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Original](baseline/desktop.png) | [Updated](result/desktop.png) | Pass. Task search, server count, record entry, Back and saved view. |
| Tablet 768 × 1024 | [Original](baseline/tablet.png) | [Updated](result/tablet.png) | Pass. Register fits the viewport and the record workflow completes. |
| Phone 360 × 740 | [Original](baseline/mobile.png) | [Updated](result/mobile.png) | Pass. Filter sheet takes focus, Escape returns focus, the register fits and Back restores search. |

With `ff.hse.p1901` enabled, HSEE can enter from the menu or direct link with `hse.jsa.view`. CSUP can view the register and is denied creation through the direct link. GUARD is denied entry and has no menu item. Disabling the company flag hides the HSEE menu entry and shows the flag-off state on direct entry.

A site engineer prepares the synthetic JSA. A different HSE engineer releases it, acknowledges a named crew member, prints the record PDF and completes the work. The existing workflow test also checks acknowledgement by badge and the preparer's release restriction. The PDF test interrupts the download, checks the inline error, retries and verifies the PDF signature. The server's list export registry has no JSA provider. The exercised output is the existing per-record PDF.

The pagination fixture creates 27 tasks and cancels one. The DRAFT filter returns 26. In ascending task order the second page contains only Inspection 26. Desktop and phone agree with the API, restore that page after Back, and disable Next there. The service now writes the cancellation and its audited reason in one transaction. The previous query referred to a missing column and returned HTTP 500.

The production build, scoped lint and HSE integration and browser suites were exercised against disposable data. The tablet scenario runs once under the desktop Chromium project with a tablet viewport. Playwright skips its duplicate under the phone project.

On 11 December 2026, the requester approved the P545 desktop, tablet and phone layouts on behalf of CLS. The supplied brief and checkout contained no approved JSA device pair or separate prompt contract, M-HSE contract, floorplan specification or execution guide. The implementation follows the shared ListReport, the W03 list pilot, W09 handover and the part 19.01 discovery and completion records.

Final results on the implementation commit were 18 passing API tests and 13 passing browser tests, with one duplicate tablet run skipped. The production build, TypeScript check and scoped ESLint check passed.
