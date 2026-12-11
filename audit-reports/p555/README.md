# P555 Report Incident

The W09 / M-HSE form at `/hse/incident-report` was exercised from the CSUP and HSEE role shells. The baseline was `ce6a835b918054530c8a7c8a4c05b27a449005bd`. Both roles have `hse.incident.create`. The route and menu require `ff.hse.p1903`. Location capture and voice evidence have a separate rollout flag, `ff.hse.pack32`.

| Chromium viewport | Baseline CSUP | Updated CSUP |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The original form sent the report, uploaded and linked its optional photo, then uploaded and linked its optional voice note. Restarting that sequence after a lost response could create another incident and repeat its escalations. The form now preserves the creation request identity while its outcome is unknown. Once the service confirms creation, the form keeps the record ID and resumes unfinished evidence steps. A returned upload ID is reused when retrying the attachment link. The server still applies the classification, privacy rules and escalation policy. The report and evidence stay in component memory during recovery.

A project change clears site and location. A failed lookup offers Retry and retains the draft. An empty project list explains why reporting is unavailable. Validation, a focusable error summary, keyboard-accessible file controls and upload progress are available in the form. After a confirmed save, an evidence error identifies the saved report. The action remains in document flow on phones. Success opens the existing incident record in the REPORTED state. Statistics, export, printing, investigation and approvals belong to other routes.

The separately named prompt contract, module contract, standalone form floorplan and execution guide were unavailable in this checkout. The work used the repository UI v3 design and mobile standard, shared form controls and the HSE incident service contracts. On 11 December 2026, the requester approved the P555 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

The implementation and browser tests are in `0c26063d58cd73cb445d5fddb590904192126bc4`. The recovery test interrupts the options lookup, validates the negative LTI case and an invalid person's name, then discards successful server responses to both incident creation and photo linking. It checks the retry keys, record count, attachment count, field retention and keyboard focus. The access test checks CSUP menu visibility, direct access denied to STOREMGR, and the disabled company rollout. The Telugu phone scenario verifies the location, photo and voice note against the stored incident.

All six P555 cases passed on the final build. The full incident lifecycle passed on each viewport, and the phone-only Telugu capture passed on mobile. Its desktop and tablet variants were skipped by design. Camp and ESG passed across all three viewports in the broader run. The production build, typecheck, changed-file lint and 34 HSE service tests passed. The initial service command failed in the restricted runner. The rerun with local test listeners enabled and concurrency limited to two completed with zero failures.
