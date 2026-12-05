# P089 Accountability Report and P090 Notifications

The reviewer approved both routes at all three sizes. Each before/after pair uses an isolated company and the same synthetic workflow. A project director submitted a site inspection document, and a project manager rejected it. The auditor viewed the resulting report, and the submitting director received the notification.

| Route | Desktop, 1280 × 800 | Tablet, 768 × 1024 | Phone, 360 × 740 |
| --- | --- | --- | --- |
| P089 `/reports/accountability` | [Before](before-report-1280.png) · [After](after-report-1280.png) | [Before](before-report-768.png) · [After](after-report-768.png) | [Before](before-report-360.png) · [After](after-report-360.png) |
| P090 `/notifications` | [Before](before-notifications-1280.png) · [After](after-notifications-1280.png) | [Before](before-notifications-768.png) · [After](after-notifications-768.png) | [Before](before-notifications-360.png) · [After](after-notifications-360.png) |

## Acceptance checks

| Route and access | Expected result | Evidence |
| --- | --- | --- |
| P089 · AUD · `acc.report.view` · `ff.eng.p0405` | Score totals, drill-down counts and CSV agree for the selected project and UTC dates. Export failure leaves the filters available for retry. | A one-day fixture includes records at midnight and the last millisecond. Two PM actions and one PD action appear in the report and CSV. The following midnight is excluded. The role filter applies before pagination. Browser checks cover CSV, XLSX and PDF download, invalid dates, navigation, flag and role restrictions. |
| P090 · PD · personal inbox · `ff.eng.p0406` | Live workflow events reach the recipient. The recipient can read, archive and restore the item. A failed action leaves the notification and search available for retry. | Browser checks exercise live delivery, bell and detail navigation, single and bulk read actions, archive failure and retry, restore, keyboard tab switching, menu and flag. The server constrains each operation to the recipient and company. |

The scoped browser checks measure page overflow, focus and the 44px target size of the primary filter control. Axe WCAG 2 A/AA and 2.1 A/AA scans found zero serious or critical violations in the six route views. The report and form references were the repository’s W03 floorplan captures. The standalone prompt contract, M-ENG contract, and execution guide referenced in the briefs were unavailable in the workspace.

The local branch builds on the approved P087/P088 checkpoint `20f1926`. The next integration step is review for merge.

## Verification results

Implementation commit `487ac8549690c4631fc2990b4d5f736b4f9b3362` passed the production build, TypeScript, targeted lint and whitespace checks. The backend regression run passed 60 tests across accountability, notifications, engineering, documents, workflow and Excel. The browser regression run passed 18 tests across four specs, with four configured skips for mobile repetitions. The final focused browser scenario also passed, including the unrelated storekeeper’s empty personal inbox and denied report access. An initial lint finding on the UTC date label was corrected in the English and Hindi catalogues.
