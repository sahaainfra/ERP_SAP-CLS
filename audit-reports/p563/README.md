# P563 Inspection Schedules

The W09 / M-HSE list report at `/hse/inspection-schedules` was captured at baseline `f7ec020a2bc4841a07078cb1fba87fb13adc61c1`. The screenshots use HSEE, the enabled `ff.hse.p1904` rollout, and two synthetic schedules with different cycles.

| Chromium viewport | Baseline HSEE | Updated HSEE |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The baseline listed schedules by next due date. The site, register type, frequency and last completion columns expected fields the list response did not supply. The corrected register populates those columns and opens a schedule through the existing scoped record API. The read-only detail shows its checklist, frequency, due date, overdue state when applicable, last completion date and result. Back restores the search, sort, filters and page.

HSEE holds both view and create permission. Site engineers (SE) can read schedules without requesting the create-only options. Site supervisors (CSUP) lack the route permission. The registration form uses approved checklists, offers only sites in the caller's creation scope, and explains when no approved checklist is available. A recoverable lookup failure preserves the entered fields. Retrying after a lost create response uses the same request key.

The page has no registered export, print, bulk action or approval. Inspection recording, editing and deletion are separate service operations. A future recording control would need separate owner acceptance covering permission, project and checklist matching, due-date recalculation, and the corrective observation raised by a failed inspection.

The named prompt contract, module contract, standalone floorplan and execution guide were unavailable in the checkout. The shared ListReport and repository UI v3 design and mobile standard supplied the floorplan defaults. On 11 December 2026, the requester approved the P563 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation and tests are in `05a9f3fbcf4ef294e96fbf1472a7fad4c7f39e0b`. The browser fixtures cover a missing search result, saved views, a 44-pixel record link, phone filter-sheet focus, horizontal overflow and a 27-record filtered result with two records on its final page. The role checks exercise allowed and denied menu and direct access, suppressed creation lookups for SE, and the disabled rollout. The creation fixture exercises a company with no approved checklist, failed lookup and recovery, invalid inspection frequency, and a lost successful response followed by retry. It verifies one saved schedule.

The service tests check the list fields after recording an inspection, site choices for a project-scoped HSEE, matching checklist evidence, the recalculated next due date and the high-severity observation produced by a failed inspection.

All six schedule cases passed on the committed revision. The related camp, ESG and safety browser scenarios passed at all three viewports, for 15 distinct passing browser cases. The production build, typecheck, changed-file ESLint and all 36 HSE service tests passed. The two schedule-specific service regressions also passed against the final query implementation.
