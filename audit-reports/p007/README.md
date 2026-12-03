# P007 Data Health

The report at `/admin/data-health` shows the latest installation-wide integrity run, its actor and time in IST, and each registered check's result, severity, counts and sample identifiers. Each History button requests the ten newest results for that check. The KPI cards now precede report actions, the run restriction is visible to SYSADM, and a failed history read can be retried with the keyboard while retaining the open check.

Implementation commit `cd6c50cc` on `p007/data-health` follows approved local P006 commit `89cff9b1`. The attachment supplied no pinned SHA. The repository UI audit identifies the page as a migrated Overview. The separate prompt contract, module contract, floorplan and execution guide were unavailable. Visual approval is pending.

## Browser evidence

Each before capture shows SYSADM viewing the registered route against a fresh installation. Each after capture shows SYSADM viewing a controlled report with one check in each status. The last run falls just after midnight in IST.

| Chromium viewport | Original | Updated |
|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/desktop-report.png) |
| Tablet 768 × 1024, touch | [Before](screens/before-tablet.png) | [After](screens/tablet-report.png) |
| Phone 360 × 740, touch | [Before](screens/before-mobile.png) | [After](screens/mobile-report.png) |

## Acceptance

- With `ff.core.p0102` enabled, SYSADM can follow the Technical Console menu or open the route directly using `core.integrity.view`. ITADM can also run checks with `core.integrity.run`. PM is denied. Disabling the flag for a registered company hides its menu entry and blocks the route.
- Checked and failure counts reconcile with the latest history row. Two failures appear as two sample identifiers. An unrun check has missing counts, while a completed check can have zero. The CSV comparison covers every column, all rows in report order, empty fields, exact zeroes and the IST timestamp.
- A failed summary can be reloaded. A failed history read shows a correlation ID and supports keyboard retry. During an ITADM run, the control is disabled and progress is announced. A failed run can be retried.
- The existing server transaction writes the results, audit record and completion event. API tests verify the stored actor, correlation ID, outbox record and idempotent replay. The route offers synchronous integrity checks and CSV export. Charts, project or period selectors, financial-year changes, document numbering, job control and approval actions are outside this route.
- The first live check detected an orphan created by an old fixture using an unregistered company ID. The tests now use the seeded company and create separate registered companies for flag changes. Fixture creation supplies the API's required idempotency key. The clean-run assertion remains in place.

[Verification results](checks.txt)
