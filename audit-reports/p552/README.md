# P552 Active Permits Board

Route `/hse/permit-board`. Baseline `3b6ee43df3ffdc1aae95384cfc6a7d46ad01b21f`. Implementation and regression tests `ea930c44fb059ceacb299d8118cfc859981380bd`. Final label correction `59496f2f9ec19527a5679a9289fb22d8b3f67fe4`.

The site selector originally called `/plans/options`, which requires `hse.plan.create` and returns company sites. It now reads `/permits/board/sites` under the board’s existing `hse.permit.view` permission and `ff.hse.p1902` flag. The lookup applies the same company, project and site visibility filter as the board rows. The default option now reads “All sites” and covers every visible site. Changing the selection still filters `GET /permits/board` by site ID. A failed lookup or board read has its own retry, and the selected site stays visible during recovery.

The server orders permits by end time. The board retains its five groups and 30-second refresh. Cards link to the permit record and show work, state, risk, place, validity, remaining minutes, workers, supervisor and any suspension reason. This read-only route has no submit, draft, decision or export action. Permit issuance, suspension and closure are exercised through the existing lifecycle test.

| Chromium viewport | HSEE active permit before | HSEE active permit after |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The before images come from the final P551 lifecycle run of the same board implementation. The after images come from the real permit lifecycle on the updated board. A separate synthetic response exercises all five groups with high-risk warnings, suspension reason, record links and target sizes. Site-supervisor scenarios exercise the menu, direct URL, initial selection, empty site, interrupted reads, retained selection, retry and keyboard focus. The restricted PRM role and disabled rollout are checked through both entry points.

The brief specifies the CLS Form floorplan. The separately named prompt contract, module contract, floorplan document and execution guide were unavailable in this checkout. The board uses the existing shared HSE controls and repository UI v3 standard. On 11 December 2026, the requester approved the P552 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

All nine final browser cases passed across the three viewports, including the corrected default label, CSUP recovery and access checks, all HSEE state groups, and the real permit lifecycle. All 31 permit, incident, safety, camp and ESG service tests passed, including project-scoped site eligibility. The related camp and ESG browser tests passed on each viewport. An earlier tablet lifecycle run timed out opening the permit types page during a rebuild. Its clean rerun on the finished build passed. The production build, TypeScript, changed-file ESLint and route policy registry check passed.
