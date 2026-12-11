# P568–P569 · Carbon emissions and environmental consents

Baseline `27be0fbf9231352d6243052b06cbe39f544c2451` includes P565–P567. Implementation `99ec150bf63e1a7e43761de5847fb9ca4c250fe4`. Both routes require `hse.esg.view` and company feature flag `ff.hse.p1905`.

| Route | Expected and observed behavior |
| --- | --- |
| P568 · `/hse/carbon` | The engineer's March 2025 report shows 1,250 kWh. A second site's 981 kWh and February's 632 kWh are excluded by the requested site and period. The CSV matches the displayed scope. The PDF uses the same parameters and opens as a PDF download. Missing factors appear beside the affected activity, and an empty period has an empty state. Reversed months prevent export. The period inputs remain available during query failures and survive reload. |
| P569 · `/hse/consents` | The register opens on the second page of 26 sorted CTE consents and restores that page with Back. Desktop saves a named view. Phone opens the filter sheet with focus on its close control and dismisses it with Escape. An engineer can create a consent. Reversed dates disable saving. After a lost response, the original number and authority are retained. Retry produces a total of 27. |

HSEE has both route menu entries, consent recording and carbon export. SE can read both routes. CSUP receives the denied state and has neither menu entry. Disabling the flag blocks direct links for HSEE and removes both menu entries. The consent list uses the shared list-report contract. It has no registered row-detail route, selection action or list export. Carbon export and print retain their existing server permissions, audit actions and formats.

## Browser evidence

Each screenshot uses HSEE with synthetic data. Chromium ran at 1280 × 800, 768 × 1024 and 360 × 740. The tests check for horizontal page overflow. A full-page capture can be taller than the viewport.

| Route | Desktop | Tablet | Phone |
| --- | --- | --- | --- |
| Carbon | [Before](desktop-carbon-before.png) / [After](desktop-carbon-after.png) | [Before](tablet-carbon-before.png) / [After](tablet-carbon-after.png) | [Before](mobile-carbon-before.png) / [After](mobile-carbon-after.png) |
| Consents | [Before](desktop-consents-before.png) / [After](desktop-consents-after.png) | [Before](tablet-consents-before.png) / [After](tablet-consents-after.png) | [Before](mobile-consents-before.png) / [After](mobile-consents-after.png) |

The named prompt and M-HSE contract files were unavailable in the checkout and attachments. The route briefs, registered routes and shared CLS form/list floorplans supplied the acceptance criteria. The briefs list visual approval as pending. The next dependency is HSE owner review of the screenshot pairs.

## Execution results

The production build, TypeScript check, targeted ESLint check and 10 ESG/camp service tests passed. All three baseline captures passed. In the first post-change Chromium run, 12 of 15 scenarios passed. The other three inspected Chromium's network response body for a downloaded file and received an empty string. The corrected test reads the saved CSV and PDF files and checks the request scope. All three corrected scenarios passed against fresh fixtures.
