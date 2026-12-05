# P091 Notification Preferences

The personal settings page at `/notifications/preferences` uses the Form floorplan and feature flag `ff.eng.p0406`. The baseline was `5e6f1d0` and the implementation commit is `dfbc00886e6c4149d353f08bc5ae0a6c5c4f12a7`.

| Viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop, 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet, 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone, 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

## Acceptance results

| Check | Result |
| --- | --- |
| Personal defaults and access | Passed. The synthetic PM began with the default channels. Save stayed disabled on an untouched or reverted form. A separate SK user saw their own defaults. The menu and direct link worked with the flag enabled. Disabling it hid the menu entry and gated the direct route. |
| Required channels and quiet hours | Passed. Mandatory security and statutory channels stayed enabled. A missing quiet-hours start time prevented submission. After saving a changed start time, the pre-existing Sunday quiet day and end time remained intact. |
| Concurrent saves | Passed. A second screen saved a daily digest before the first screen’s initial save. The first screen received a conflict, loaded the latest values, retained its edited channel, and saved the combined settings after review. Existing API clients can omit the version. The page sends an explicit null version for its first save. |
| Connectivity and language | Passed. A failed settings save retained the entered time and channel. A failed immediate language change retained the selection for retry. Saving Telugu through the existing UI language endpoint preserved the separate channel draft. |
| Test notification | Passed. The server accepted the test but the browser received a simulated failure. Retrying reused the request key and produced exactly one personal notification. |
| Accessibility and layout | Passed. Chromium found no horizontal page overflow at the three sizes. The focused channel checkbox had a label target of at least 44 × 44 CSS pixels. Scoped axe WCAG 2 A/AA and 2.1 A/AA scans reported zero serious or critical findings. The form actions scroll with the page. |

The feature uses the existing personal preferences read/save, screen-language update, and test-notification operations. The supplied brief and the repository’s [Form desktop](../w03/floorplans/form-SYSADM-desktop.png) and [Form mobile](../w03/floorplans/form-SYSADM-mobile.png) references guided the review. The separately named prompt contract, M-ENG contract and execution guide could not be located in the workspace.

The production build, TypeScript, targeted ESLint and whitespace checks passed. All 56 server tests passed. The notifications and documents Playwright suites passed 11 cases, with three mobile repetitions skipped by design. The P091 scenario explicitly checked all three viewports. Visual approval is pending reviewer sign-off on the captures above.
