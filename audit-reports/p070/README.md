# P070 · Workflow Definition Editor

At `/admin/workflows/editor?id=<id>`, typing “Check drawing”, pressing Enter and typing “Check dimensions” produced one item, “CheckdrawingCheckdimensions”, on all three baseline devices. The updated editor keeps the typed text, then trims and removes empty lines on save. The saved definition contains two checklist items in the original order.

Baseline `d3ff6e9dfc623d90607f59a9b5e1f64190382733`. Implementation `83e518d06133d912b89d3b312c30b96545aa43d0`.

## Acceptance

| Case | Verified outcome |
| --- | --- |
| Maker and deep link | SYSADM opened a synthetic ENG_SAMPLE_DOC draft. A failed save focused the error summary and preserved the checklist. Retrying persisted the expected items. A failed comparison retained the selected version and offered a working retry. |
| Validation and activation | Submitting an empty definition name closed the confirmation, focused the error summary and left the stored revision untouched. The existing workflow suite checked duplicate step codes, then corrected, saved and submitted a definition through the three-person activation chain. |
| Concurrent updates | A second maker saved a new name. The first maker’s save produced a conflict and kept the local text. Cancelling reload preserved it. Confirming reload displayed the second maker’s saved definition. Cancelling deletion kept the draft and confirming deletion removed it. |
| Menu and roles | A process manager (PROCMGR) could open the menu entry, the empty editor and a read-only draft. A storekeeper (SK) saw the permission screen on direct entry and had no menu entry. Disabling the company flag blocked direct entry and hid the menu link. The route requires `eng.workflow.view` and `ff.eng.p0401`. Editing requires `eng.workflow.define` and an editable status. |
| Accessibility and devices | The populated form passed the axe WCAG A/AA scan for serious and critical findings at all three widths. Tests checked error focus, Escape, page overflow and the 44 px save action on touch devices. The route crawl passed the shell and accessibility checks on the empty editor. |

## Browser evidence

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone · 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

The production build, type check, targeted ESLint, 12 route checks and 25 service tests passed. The workflow, documents, engineering and scoped crawl suites passed 19 browser cases and skipped seven viewport duplicates or cases assigned to another device. The workflow engine tests include delegation, SLA escalation, tenant isolation and versioned access. The editor has no import or export control.

**The desktop, tablet and phone captures were reviewed side by side.** Five of the nine stored snapshot comparisons passed on both revisions. The phone exceeded the 1% tolerance in all three themes, as did the high-contrast tablet. Review found no new clipping or overlapping controls in the captured views. The P070 brief lists no approved page-and-device reference. The supplied W02/M-ENG brief and the [04.01 workflow completion record](../../docs/erp/COMPLETION/04.01.md) informed the work. Standalone prompt, module, form floorplan and execution-guide files were unavailable in the checkout.
