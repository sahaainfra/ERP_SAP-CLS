# P557 and P558 HSE acceptance

Baseline `3327d104`. Implementation `2b252baf` on `p557-p558-hse`. Playwright ran Chromium in the role-aware shell with disposable companies and synthetic records. The separate prompt contract, M-HSE contract and execution guide were unavailable. The briefs, W03 report and form pilots, W09 handover and part 19.03 and 19.04 discovery and completion records supplied the local references.

| Chromium viewport | P557 Lessons Learned | P558 Safety Observation |
| --- | --- | --- |
| Desktop 1280 × 800 | [Baseline](baseline/desktop-lessons.png) · [Result](result/desktop-lessons.png) | [Baseline](baseline/desktop-observation.png) · [Result](result/desktop-observation.png) |
| Tablet 768 × 1024 | [Baseline](baseline/tablet-lessons.png) · [Result](result/tablet-lessons.png) | [Baseline](baseline/tablet-observation.png) · [Result](result/tablet-observation.png) |
| Phone 360 × 740 | [Baseline](baseline/mobile-lessons.png) · [Result](result/mobile-lessons.png) | [Baseline](baseline/mobile-observation.png) · [Result](result/mobile-observation.png) |

- **P557 `/hse/lessons`.** SE can open the company bulletin with `hse.lesson.view` and `ff.hse.p1903`. Two published lessons match the API count. An unpublished incident and the structured people data stay out of the bulletin. A second company receives an empty response. Inclusive UTC publication dates apply to the latest 200 returned lessons. Empty and reversed ranges, the unfiltered view and recovery after a failed request are covered. The bulletin has no export action.
- **P558 `/hse/observation`.** SE can open and send the card with `hse.observation.create` and `ff.hse.p1904`. The untouched form and incomplete descriptions or party selections cannot submit. A validation response focuses the error summary and keeps the entered data. After an acknowledged create response is lost, retry uses the same idempotency key. An interrupted attachment can then be retried against that record. The server holds one open observation and one attached photo. The existing field-to-office scenario verifies that SE can record corrective action and HSEE can verify closure.
- **Both routes.** The allowed SE menu and direct links are covered, GUARD sees permission denial and no menu entries, and disabling each flag shows the flag-off state. No horizontal page overflow was observed in the three viewports. The observation submit target is at least 44 px. The route test uses a browser file fixture for camera evidence.

Visual approval is pending from the CLS page owner. Review the before and after screenshots on the three viewports for signoff.

Final results passed the production build, TypeScript check, scoped ESLint, 21 API tests and 11 browser tests. Playwright skipped the duplicate tablet case under the phone project.
