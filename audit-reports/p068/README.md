# P068 · Sample Material Requests

A project manager opening a submitted material request at `/admin/sample-requests?open=<id>` can now read its saved version beside its owner and dates. The baseline omitted version 2 of the synthetic Bridge reinforcement request at all three widths. The header reads the same version the service uses to check edits and submissions.

Line attachments open in a native modal in both the form and the object view. Escape and Close dismiss it. Persisted line IDs keep the original button mounted when the object rerenders, so keyboard focus returns to the same line.

## Acceptance

- PM opened the numbered request directly, read version 2, opened line attachments, returned focus with Escape, and returned from a missing record to the register. A PM in another company could not read the fixture through the API.
- The PM menu included the route. The field engineer (SE) had no menu entry and received the permission screen on direct entry. Disabling `ff.ui.p0302` for the fixture company hid the route from PM and blocked direct entry. The route requires `core.sample.use`.
- Existing object tests exercise allowed and disabled actions, supporting documents, approval, return, amendment, resubmission, the timeline and PDF download. The W03 object floorplan and the [03.04 completion record](../../docs/erp/COMPLETION/03.04.md) describe those behaviors.

## Browser evidence

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone · 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

Baseline `d3ff6e9dfc623d90607f59a9b5e1f64190382733`. Implementation `cdc7ad845d4f42d27527dd410552f33be5aa4a29`. The production build, type check, targeted ESLint, 32 API and policy checks and 12 device-specific route cases passed across the two briefs.

The desktop, tablet and phone captures were reviewed side by side. The route exceeded the repository’s 1% difference threshold at each width in light, dark and high-contrast themes on both the pinned baseline and the candidate. The brief identifies no approved page-and-device reference. Review found no new clipping or overlapping controls in the captured views. Standalone prompt, module and floorplan contract files and the execution guide were unavailable in this checkout.

The broader browser run covered accessibility, offline behavior, documents, engineering, request objects, workflows and the crawl restricted to these two routes. Of 68 cases, 55 passed initially and nine were skipped by the suite. The high-contrast component gallery and mobile drawing comparison passed on isolated reruns. Two workflow tests changed titles during initial discovery and passed in the subsequent full workflow run on the committed code.
