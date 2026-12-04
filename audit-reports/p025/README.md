# P025 Shadow Comparison Report

Route `/admin/formulas/shadow` in M-CORE, on local branch `p025/shadow-report`. The baseline was GitHub main commit `bbaafa0caadc08b01d719415b555223fa8b22c3b`. The implementation commit is `7ff4886c949506219c5d1e8d76bec8ff18cbae51`. The checkout lacked the named prompt contract, standalone module contract and execution guide. The implementation follows the registered route, the comparison service, the existing Field and QueryState components, and the W03 form floorplan.

## Acceptance

The report compares formula versions against supplied cases and up to 200 recent calculations for the company. Live shadow results have their own candidate-scoped summary. Comparing and exporting are the actions on this page. Formula approval and activation belong to the registry workflow.

- SYSADM and PCMGR can open the menu entry and direct link with `core.calc.view`. PM receives the permission state. Disabling `ff.core.p0106` for the company hides the menu entry and blocks the direct link. The registry return link and the `code` and `candidate` parameters remain available.
- A new form selects the current baseline when available and suggests a different candidate when possible. A single-version formula, an unknown candidate, or two identical selections prevent submission. The empty-registry fixture disables Compare. A controlled live-summary fixture displays run counts and both versions' outputs.
- On all three baseline devices, submitting `[null]` left the sample-cases field without an inline validation state. The candidate rejects malformed or structurally invalid cases before sending a request, marks and focuses the field, and explains how to correct it. An empty list with zero recent calculations also gives a field error.
- A simulated 503 preserves the input cases, recent-count value and correlation ID. Compare shows progress and disables repeat submission. A retry reaches the real service. Changing a draft clears the previous result and export. A delayed real response for the previous formula cannot repopulate them.
- The deterministic fixture compares two rounding rules. The two samples produce one identical case and one difference of 0.25. The download matches the expected CSV bytes, filename, column order and CRLF endings. The existing audit endpoint records two output rows and the sensitive-report flag.
- The final build exercises all three viewports. Checks cover keyboard focus, the 44 px Compare and registry-link targets, horizontal overflow, and the route accessibility crawl.

| Viewport | Original | Final | Comparison output |
| --- | --- | --- | --- |
| 1280 × 800 | [Desktop](screens/before-desktop.png) | [Desktop](screens/after-desktop.png) | [Desktop](screens/result-desktop.png) |
| 768 × 1024 | [Tablet](screens/before-tablet.png) | [Tablet](screens/after-tablet.png) | [Tablet](screens/result-tablet.png) |
| 360 × 740 | [Phone](screens/before-mobile.png) | [Phone](screens/after-mobile.png) | [Phone](screens/result-mobile.png) |

## Verification

The production build, type check, scoped lint and route registry check for 5,327 routes passed. All 112 service checks passed, including calculation rules, concurrent numbering, company financial years, job retries, outbox delivery and event audit. The nine P025 browser scenarios passed. The related About, Architecture, Calculations and crawl run passed 50 checks and skipped the redundant mobile crawl. The desktop crawl timed out waiting for the main element during a rebuild. Both crawl checks passed on the completed build, including all three widths and the desktop accessibility scan. [Test results](checks.txt)

The visual suite passed the 360 px and 768 px comparisons in each theme. At 1280 px, both the candidate and an independent build of the baseline exceeded the 1% tolerance against the stored snapshots. Differences were 12,690 pixels in light, 12,900 in dark and 12,958 in high contrast. For each failure the baseline and candidate actual images were byte-identical. The brief supplied no approved page and device reference. The user approved the light, dark and high-contrast desktop screenshots on 4 December 2026.
