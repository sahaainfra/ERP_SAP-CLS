# P546 Site Induction

The baseline was the P545 checkpoint `b9bb3eea`. Chromium ran the registered route `/hse/induction` with a disposable company, a synthetic learner and one site induction. The HSEE role has `hse.induction.view` and can record attendance. CSUP can read the register and check a badge. HSEO can export the register. GUARD cannot open the route or find it in the menu. The company flag is `ff.hse.p1901`.

| Chromium viewport | Original HSEE register | Updated HSEE register | Expected and observed |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Baseline](baseline/desktop.png) | [Result](result/desktop.png) | Pass. The learner is visible, search survives Back, a saved view can be created and the recording form recovers after a failed options request. |
| Tablet 768 × 1024 | [Baseline](baseline/tablet.png) | [Result](result/tablet.png) | Pass. The register fits the viewport, links open the record and the gate result clears when the badge changes. |
| Phone 360 × 740 | [Baseline](baseline/mobile.png) | [Result](result/mobile.png) | Pass. Cards identify the learner. The filter sheet takes focus, Escape returns focus, and the gate action meets the 44px target. |

At baseline the API returned the learner under `personName`, while the shared register read `person`. The same mismatch affected code, date and score. The register now supplies its column keys alongside its existing record fields. The object link remains `/hse/induction?id=<id>`. The learner search clears the selected person when the operator changes the search text.

The Site Induction flow exercises site content, quiz scoring, manual attendance, badge attendance and gate checks. The service tests cover rejection, cancellation, expiry and the worker's deployment clearance. Failed connectivity during form loading can be retried in place.

The existing export entry now supplies the shared export service with the row count, columns and filtered records. The officer downloads CSV, XLSX, PDF and a selected-row CSV. HSEE cannot export. The API fixture verifies filtered exports beyond 100 rows, selected IDs, audit entries and flag-off denial. Named learner records use the platform's personal-data export control.

On 11 December 2026, the requester approved the P546 desktop, tablet and phone layouts on behalf of CLS. The separate prompt contract, module contract and execution guide were unavailable in this checkout. The attached brief, part 19.01 discovery and completion records, W03 list pilot and W09 handover supplied the local reference.

The tested code and tests are at `e28049ff` on `p546-hse-induction`. The two-project fixture grants a supervisor company-wide read access and export access on one project. Its file contains only the permitted project. The desktop and phone pagination fixture checks 26 rejected attempts over two pages against the server's sorted results. Back returns to page two after opening the record.

An initial combined browser regression hit HTTP 429 on the separate mobile compliance CSV endpoint after completing induction. The final verification uses separate disposable servers for the P546 and existing HSE suites so they do not share a download quota.

Final verification passed the production build, TypeScript check, scoped ESLint, 18 API tests, five P546 browser cases and eight existing browser regressions. Playwright skipped the duplicate tablet case in its phone project.
