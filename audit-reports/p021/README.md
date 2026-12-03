# P021 · Scheduled Jobs

The registered Operations form at `/admin/operations/schedules` requires `core.schedule.view` and the company flag `ff.core.p0104`. The implementation commit is `b20f918`. The brief supplied no pinned SHA or approved page-and-device reference, so the baseline is GitHub main `d22138b`. The separate prompt contract, M-CORE document, floorplan and execution guide were unavailable. This route reuses the existing form dialog, field errors, cron parser, preview API and change-request workflow.

## Acceptance

| Scenario | Expected and observed |
| --- | --- |
| Baseline and untouched draft | The original page sent a change request even when only the reason changed. This reproduced on desktop, tablet and phone. Now an untouched dialog closes with Escape, and submitting an unchanged schedule focuses the cron field, explains which settings can change and makes zero write requests. |
| Validation and preview | An invalid expression identifies the cron field and displays the parser error. Correcting it produces five server-calculated IST occurrences. Editing clears the previous form error and hides obsolete preview dates. |
| Service interruption | A delayed submission disables the save button. A simulated 503 displays its correlation ID. Cron, enabled status and reason survive the failure. Retry sends exactly the changed values and the same reason. |
| Maker and checker | ITADM requests the change. The schedule retains its original cron and status while the decision is pending. The maker sees no decision controls. Another request against the same schedule returns the existing open-request conflict. SYSADM opens Schedules through the menu, reads the proposal and approves with the existing versioned action. Only approval applies the effective values. Rejection leaves the original schedule intact. |
| Menu and access | SYSADM can view and decide an eligible request. Editing requires `core.schedule.manage`. PM and a company with the flag disabled have neither access to the page nor a navigation link to its exact route. The pending-request list uses the existing server type and status filters before pagination. |
| Empty and recovery | A failed schedule read shows its correlation ID. Retry after recovery renders the empty state. The modal keeps its actions in normal flow on the phone. The document fits the viewport in the approval view. |
| Business effects | The API suite verifies maker-checker separation, schedule changes and their audit entries. Jobs, event delivery, four-process numbering and financial-year rollover were exercised through their service suites. The schedule form exposes no numbering, export or financial-year mutation. |

## Role and device evidence

| Chromium viewport | Original SYSADM view | ITADM draft | SYSADM decision |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [Draft](screens/draft-desktop.png) | [Approval](screens/after-desktop.png) |
| Tablet 768 × 1024 | [Before](screens/before-tablet.png) | [Draft](screens/draft-tablet.png) | [Approval](screens/after-tablet.png) |
| Phone 360 × 740 | [Before](screens/before-mobile.png) | [Draft](screens/draft-mobile.png) | [Approval](screens/after-mobile.png) |

Visual sign-off is pending. Production build, TypeScript, scoped ESLint, whitespace and route verification passed. [Check results](checks.txt).

All nine route scenarios and all 72 unit and API checks passed. The neighboring suite passed 46 browser cases and skipped three duplicate mobile visual runs. Its light, dark and high-contrast screenshot checks passed at 360 and 768 px and failed at 1280 px. An independent run on the original main commit reproduced the three desktop differences in the shared shell. The page is masked in this visual suite. The unmasked SYSADM and ITADM screenshots above are available for owner review.

## Merge review

The reviewed 1280 px captures reflect the current sidebar navigation and messaging dock in light, dark and high-contrast modes. The three desktop expectations were refreshed at the existing comparison threshold. The page now uses the shared 44 px minimum touch-target token.
