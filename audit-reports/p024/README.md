# P024 Formula Registry

Tested `/admin/formulas` on branch `p024/formulas`. Baseline `bbaafa0caadc08b01d719415b555223fa8b22c3b`. Implementation `7d2264718d3c0b111d47e6fd56915fb8db153523`. The checkout lacked the named prompt contract, standalone M-CORE contract and execution guide. The registered route, calculation APIs, existing form controls and W03 form floorplan supplied the implementation references.

## Results

- All three baseline viewports reproduced the same error. After converting 100 MT to 100,000 KG, selecting MT as the next destination relabeled the completed result as 100,000 MT. The completed result now displays its submitted destination. The converter shows progress while waiting.
- The registry lists formula versions, effective dates, rounding, owners and pending changes. SYSADM can open it through the menu and by direct link. PCMGR can view formulas with editing disabled. PM receives the permission state. Disabling the company flag hides the entry and blocks the direct link for SYSADM. The route uses `core.calc.view` and `ff.core.p0106`. Writes require `core.calc.manage`.
- Escape closes an untouched new draft and returns focus to its opener. Invalid JSON structure focuses the first invalid field, shows the summary and inline message, and sends no write. A 503 preserves the draft for retry. A stale edit retains the original row version and local text through repeated conflicts. Reopening the editor lets the user work from the updated version.
- Conversion factors retain their item scope. Adding a duplicate displays the conflict in its own dialog. A failed removal keeps the row and offers another attempt using the existing Remove action. The tests completed both writes using synthetic item codes.
- Filtered CSV export produced the expected filename, seven column headers, values, row order and CRLF endings. The export audit recorded one row for the one-formula fixture. The bench and trace, draft-to-shadow comparison, request for activation and two independent approvals passed through the existing workflow.

## Evidence

| Device and viewport | Baseline | Final | Recoverable save error |
| --- | --- | --- | --- |
| Desktop, 1280 × 800 | [Original](screens/before-desktop.png) | [Registry](screens/after-desktop.png) | [Draft](screens/retry-desktop.png) |
| Tablet, 768 × 1024 | [Original](screens/before-tablet.png) | [Registry](screens/after-tablet.png) | [Draft](screens/retry-tablet.png) |
| Phone, 360 × 740 | [Original](screens/before-mobile.png) | [Registry](screens/after-mobile.png) | [Draft](screens/retry-mobile.png) |

The production build, type check, scoped lint and registry check for 5,327 routes passed. The 112 service checks covered calculation rules, concurrent numbering, company financial years, outbox delivery, retries and audit. Twelve P024 browser scenarios and 51 related browser checks passed. The suite skipped one duplicate mobile crawl because its desktop project visits all three widths. The crawl includes accessibility and overflow checks. The draft scenario checked focus and the 44 px save action. [Test results](checks.txt)

## Visual review

The legacy visual checks failed at 360 px in all three themes. Both builds differed from the stored reference by 12,966 pixels in light, 12,799 in dark and 14,220 in high contrast. The actual screenshots from the candidate and the independent baseline build were byte-identical. The suite stopped before the larger viewport comparisons. The brief supplies no approved page and device reference. The user approved the light, dark and high-contrast phone screenshots on 4 December 2026.

The user approved the integrated 768 px and 1280 px captures in light, dark and high contrast on 4 December 2026. These captures are the tablet and desktop visual references.
