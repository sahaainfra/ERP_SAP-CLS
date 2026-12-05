# P069 · Workflow Definitions

A maker at `/admin/workflows` can retry creating a workflow version after losing the response. The baseline reset the selected type on failure on all three devices. The form keeps the type, displays progress while saving and reuses the first request’s idempotency key on Retry. The server returns the original draft ID. A new selection starts a separate request.

## Acceptance

- SYSADM filtered the register, received a simulated service failure, kept the filter text and retried to the empty state. The draft test let the real server commit a version of ENG_SAMPLE_DOC, replaced its response with a 503, then confirmed that retry opened the editor for the very same version.
- The process manager (PROCMGR) could reach definitions through the menu and direct link, with no version-creation control. The storekeeper (SK) saw the permission screen and had no menu entry. Disabling `ff.eng.p0401` for the company gated both entry points. Reading requires `eng.workflow.view` and drafting requires `eng.workflow.define`.
- The existing workflow engine tests cover validation, version activation, delegated approvals, SLA, cross-project restrictions and monitor export. The W02 form brief and the [04.01 completion record](../../docs/erp/COMPLETION/04.01.md) describe the workflow contract. The register links to the editor and monitor. It has no document import, export or activation control of its own.

## Browser evidence

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone · 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

Baseline `d3ff6e9dfc623d90607f59a9b5e1f64190382733`. Implementation `cdc7ad845d4f42d27527dd410552f33be5aa4a29`. The production build, type check, targeted ESLint, 32 API and policy checks and 12 device-specific route cases passed across the two briefs.

The desktop, tablet and phone captures were reviewed side by side. The route exceeded the repository’s 1% difference threshold at each width in light, dark and high-contrast themes on both the pinned baseline and the candidate. The brief identifies no approved page-and-device reference. Review found no new clipping or overlapping controls in the captured views. Standalone prompt, module and floorplan contract files and the execution guide were unavailable in this checkout.

The broader browser run covered accessibility, offline behavior, documents, engineering, request objects, workflows and the crawl restricted to these two routes. Of 68 cases, 55 passed initially and nine were skipped by the suite. The high-contrast component gallery and mobile drawing comparison passed on isolated reruns. Two workflow tests changed titles during initial discovery and passed in the subsequent full workflow run on the committed code.
