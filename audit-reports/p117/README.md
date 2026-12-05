# P117 Sync Status

The registered route is `/field/sync`, with the optional filter `?show=waiting|photos|decide|supervisor|refused`. The company flag is `ff.eng.p0415`. The registry declares no route permission. On checking, the report covers only this device's encrypted queue for the signed-in person. The supervisor section additionally needs `off.sync.confirm`, which the server checks per project. No access was added.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

The baseline captures show the empty queue. The updated captures use a deterministic queue with one record in each of four states. Baseline commit `d86122569ee93a08c61b966e4c56036239ce549b`. Implementation commit `fc1c9635`.

## Route behavior

In the baseline, a failed **Send now** still reported "Everything is up to date." under the error. The report had no totals and no scope or time-zone statement. The offline button was disabled with no reason given. The empty state's "Open the forms" made a full page load, which cannot work offline. Supervisor confirm and decline errors were never shown, and several strings were untranslated.

The updated report states its scope ("the queue on this device for <user>, times in IST"). It shows the last sync, and the last attempt when that attempt failed. KPI tiles total the queue by state, and their sum always equals the queue, because unknown states count as Other. Each tile filters the list, with a filter summary and **Show all**. The filter survives a reload through `?show=`, and an empty filter gets its own message. A failed send leaves only the error. The engine's queue, its sync order and the server API are unchanged. This route has no export, print or PDF.

## Acceptance checks

- **Maker (SE `p117-maker`).** Four forms were captured offline, and the first sync was answered with fixed results (DEFERRED, REJECTED, CONFLICT, NEEDS_CONFIRMATION). The totals reconcile at waiting 1, photos 0, decide 1, supervisor 1 and refused 1, which equals both the queue count of 4 and the 4 rows.
- **Filters and states.** Refused filtered to one row with the server's message, and the URL became `?show=refused`. A reload sent the deferred record by itself, and the queue count became 3. The empty "Saved, photos waiting" filter shows its own state.
- **Failure and recovery.** An aborted send showed the error, no "up to date" message and the last attempt. Sending again delivered the refused record ("1 change(s) sent."). The server holds exactly those two records, and the conflict and supervisor items stay on the phone.
- **Offline.** The tiles count 4 waiting, Send now is disabled and the hint explains why.
- **Other roles.** EMP and PM each see only their own empty queue. PM, the approver role with `off.sync.confirm`, has no old work to confirm. EMP's "Open the forms" opens Field Forms inside the app. Switching off the company flag gated the route and removed the menu entry.
- **Accessibility.** At all three sizes there was no overflow. Buttons and action links measure at least 44 × 44 CSS pixels, and the scoped WCAG 2/2.1 A and AA axe scan found zero violations.

## Not exercised

- The supervisor list with real NEEDS_CONFIRMATION commands from the server. That needs an aged-command fixture, and the API-level decision is covered by `tests/offline.test.js`.
- Date-boundary behavior beyond the IST display that `formatDateTime` already provides.

The brief, the repository's part 04.15 records and the Report floorplan supplied the reference. The separately named contracts and execution guide were unavailable. Visual approval is pending a page-owner review.

The build, TypeScript and changed-file ESLint passed. `e2e/offline.spec.js` passed 6 cases and skipped 2 mobile repeats. The wider run and the one baseline failure, which is not part of this route, are recorded in [P116](../p116/README.md).
