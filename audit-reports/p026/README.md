# P026 Sample Bills

Route `/admin/sample-bills`, W02 / M-CORE. Baseline `19f289c4359ed8e320990cbae559533081b96a93`. Implementation `620c10c41fd8397e31cd028bcaac72e24992ef0d`. The UI audit records the hand-built list as a floorplan exception. The standalone Prompt Contract, M-CORE document and execution guide were unavailable in this checkout.

| SYSADM viewport | Expected and observed | Baseline | Candidate |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | Pass, 3 scenarios | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet 768 × 1024 | Pass, 3 scenarios | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone 360 × 740 | Pass, 3 scenarios | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

The baseline Edit action measured 20 px tall. Inspecting an interstate bill with a saved 0% GST rate also exposed the new-bill default of 18% in its editor. The candidate loads the saved inputs on every record change and provides 44 px row actions and a named keyboard-accessible scroll region. An untouched edit closes with Escape and returns focus to its opener on page two.

All nine route checks passed, covering the empty company, eleven-row fixture, newest-first ten-row pages, create, edit, server totals, trace failure and retry, submit and pinned recalculation. The two gate conditions denied ITADM and the flag-disabled SYSADM through direct access and the menu. The enabled SYSADM held core.sample.use with ff.core.p0106. This route exposes no filters, file output or document numbering operation.

Production build, type check, scoped lint, 5,327 route declarations and 108 service checks passed, including calculation, numbering, fiscal year, jobs, outbox and audit. The About, Architecture and Calculations suites passed 48 browser checks. Both route crawl checks passed, including the accessibility scan.

Visual approval is pending. Each theme's stored snapshot failed at its first comparison, 360 px. The unmodified baseline and candidate produced byte-identical actual screenshots for each of those failures. The suite stopped before the tablet and desktop comparisons. Review the populated SYSADM screenshots and reconcile the stored visual references before accepting the change.

A follow-up comparison ran all nine theme and width combinations without stopping at the first mismatch. Against the stored references, 768 px light and dark passed. The three phone images, three desktop images and 768 px high-contrast image exceeded tolerance on both base and candidate. For these seven pairs the actual base-to-candidate difference was at most 43 pixels. Visual acceptance remains pending.
