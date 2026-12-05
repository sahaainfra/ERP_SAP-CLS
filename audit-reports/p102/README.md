# P102 Alert Centre

Baseline `034cdc04`. Implementation `ed0c0dc8`. The W03 form reference, 04.09 discovery record, navigation seed, route policy, validators and export implementation supplied the contract. The standalone prompt contract, module contract and execution guide were unavailable in the workspace.

The My Work entry opens `/alerts` for signed-in users when company flag `ff.eng.p0409` is enabled. The service scopes the personal queue to its recipients and checks authority separately for project alerts and writes. Summary tiles show personal counts. Rows show severity, message, rule, occurrences, linked record, first-seen time and status. The list requests 25 rows per page. Changing page clears the selection, and removing the last matching alert returns the list to an available page.

## Acceptance

| Check | Observed outcome |
| --- | --- |
| Scope and navigation | A PM opened two overdue task alerts from the menu. An unrelated employee opening the direct URL saw an empty personal queue and no project tab. Disabling the flag hid the menu entry and blocked direct access. |
| Bulk acknowledgement | Selecting both open alerts and acknowledging them reported two successes. The existing single-alert scenario also verified individual acknowledgement and resolution. |
| Resolution | Opening the form focused the note. Blank and two-character notes disabled submission. Two simultaneous submissions produced one request. A simulated 503 showed an alert and preserved the note. Retrying sent the same idempotency key and resolved the alert. |
| Outputs | An interrupted CSV download showed a recoverable error. CSV, XLSX and PDF downloaded successfully with the expected filenames. The test verified both fixture records in CSV and the XLSX and PDF file signatures. |
| Export contract | The server exports up to 100 authorized rows for the selected view and status. Severity, rule, words and list pagination apply to the screen. The server records the export format and row count. |
| Service coverage | All 43 alert, document, operations and workflow tests passed. These cover restricted actions, duplicate alerts, workflow changes requiring approval, escalation and document revision access. Alert resolution is an operational action and has no draft approval chain or import step. |

## Browser evidence

The PM screenshots show the resolution form for the synthetic late concrete test with the company flag enabled.

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Phone 360 × 740 | [Before](original/mobile.png) | [After](updated/mobile.png) |
| Tablet 768 × 1024 | [Before](original/tablet.png) | [After](updated/tablet.png) |
| Desktop 1280 × 800 | [Before](original/desktop.png) | [After](updated/desktop.png) |

All six focused browser checks passed. The populated form fit all three widths. The submit button and selection label measured at least 44 pixels high, and axe reported zero serious or critical WCAG 2.0/2.1 A/AA findings. The production build, typecheck and changed-file lint passed. The broader alert, document, engineering and route-crawl run recorded 1 skipped, 19 passed (1.8m).

Visual sign-off is pending owner review. No approved page-and-device reference was supplied.
