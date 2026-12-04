# P022 File Storage handover

Tested route `/admin/file-storage` on branch `p022/file-storage`. The baseline was `f7a053f97dfcddf554d9f2a1bfb42b4af06f1434`. The implementation is `b7347614e665f08c958c7174a210cfd2c3fcbfd0`.

## Behavior and coverage

- A reason alone previously attempted a write on all three devices. The form now requires a settings change, identifies an empty file-type selection, and focuses the invalid control. A valid draft survives a simulated 503 and duplicate-request conflict.
- SYSADM proposes changes and a separate ITADM approves them before they apply. PM is denied. Menu and direct-route checks cover the required permission `core.files.admin` and the company flag `ff.core.p0105`.
- The history query filters file-settings requests before pagination and offers retry on failure. Rescan shows progress. Browser timing used a controlled response. Service tests exercised actual retry and quarantine behavior. The settings download preserves the JSON data and records the export through the existing audit API.
- Desktop, tablet and phone checks covered keyboard focus, accessible form errors, automated accessibility checks, touch targets and horizontal overflow. The phone file-type labels wrap and retain their size units.

| Viewport | Original | Final | Retry |
| --- | --- | --- | --- |
| 1280 × 800 | [Desktop](screens/before-desktop.png) | [Desktop](screens/after-desktop.png) | [Desktop](screens/retry-desktop.png) |
| 768 × 1024 | [Tablet](screens/before-tablet.png) | [Tablet](screens/after-tablet.png) | [Tablet](screens/retry-tablet.png) |
| 360 × 740 | [Phone](screens/before-mobile.png) | [Phone](screens/after-mobile.png) | [Phone](screens/retry-mobile.png) |

## Verification

The production build, type check, scoped lint and registry check for 5,327 routes passed. All 102 service tests passed, including concurrent numbering, company financial years, jobs, outbox and audit. All 51 selected browser checks passed across the P022 scenarios (9), approval and quarantine workflows (4), About and Architecture (36), and route crawl (2). A mobile workflow initially failed during a rebuild and passed on the final build. [Test results](checks.txt)

The legacy visual suite failed its first 360 px comparison in each theme. Against stored snapshots the counts were 10,464 pixels in light, 10,416 in dark and 13,003 in high contrast. An independent build of the baseline produced byte-identical actual PNGs to the candidate for all three failures. These tests stopped before their tablet and desktop comparisons.

The user approved the light, dark and high-contrast phone screenshots on 4 December 2026. The brief records no approved page and device pair. The prompt contract and execution guide were unavailable, so the implementation followed the repository’s route permissions, services, adjacent handover and form conventions.

The user approved the integrated 768 px and 1280 px captures in light, dark and high contrast on 4 December 2026. These captures are the tablet and desktop visual references.
