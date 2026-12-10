# Toolbox Talks and Induction Content and Talk Topics

Baseline `3327d104`, implementation `90d3ab9e`. Both routes use the shared List Report and the company flag `ff.hse.p1901`. The synthetic company contains a site, a toolbox talk, and a daily talk topic.

| Route | Role in captures | Desktop 1280 × 800 | Tablet 768 × 1024 | Phone 360 × 740 |
| --- | --- | --- | --- | --- |
| /hse/toolbox | CSUP | [Before](p547-desktop-before.png) · [After](p547-desktop-after.png) | [Before](p547-tablet-before.png) · [After](p547-tablet-after.png) | [Before](p547-mobile-before.png) · [After](p547-mobile-after.png) |
| /hse/library | HSEE | [Before](p548-desktop-before.png) · [After](p548-desktop-after.png) | [Before](p548-tablet-before.png) · [After](p548-tablet-after.png) | [Before](p548-mobile-before.png) · [After](p548-mobile-after.png) |

## Toolbox Talks

The register requires `hse.toolbox_talk.view`. It lists draft and completed talks with the recorded date and attendee count. The shared register owns filters, sorting, pagination and saved views. Search and page parameters now stay in the URL. Opening a record and returning with Back restores the list.

CSUP can create a talk from a library topic, add guest attendance and a photo, and complete it. PM can export the filtered list. The report service intersects view and export scope and applies filters and selected IDs before producing CSV, XLSX or PDF. A regression fixture with 103 talks has 102 matching records and one selected match. CSUP has no export control. PM has no creation link. A failed creation-options request exposes Retry.

## Library

The route requires `hse.induction_content.view`. Induction content and talk topics retain independent lists, searches and saved views. Each creation form follows its own permission. HSEO can save induction content with a quiz and publish a talk topic for the toolbox form. HSEE can read and search the library. CSUP is denied on direct access and has no library menu entry. A project-scoped HSEE sees only its project’s content rows and matching total. The library has no registered list export.

## Verification and review

The browser checks cover the role-aware menu, both direct routes with the flag off, record navigation, export downloads, talk completion evidence, empty search results and retry. Screenshots are full-page Chromium captures at the listed viewport sizes. Service regressions cover induction, toolbox attendance, HSE plans, camp and ESG. Broader incident escalation and permit issuance belong to separate workflows.

The briefs identify no approved page-and-device pair. The shared CLS List Report supplied the floorplan. The named prompt and module contract files were unavailable in this checkout. The remaining dependency is visual sign-off by the HSE module owner.

**Result.** Both routes passed in all three viewports. All nine final route scenarios, six camp and ESG browser regressions and 29 distinct service tests passed. The production build, TypeScript check and changed-file ESLint passed. An exploratory baseline workflow was interrupted while waiting on the separate JSA page. The updated desktop workflow subsequently passed through JSA, induction, toolbox and library.
