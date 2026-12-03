# P006 About & Build Information

**Route** `/admin/about` · **Permission** `core.about.view` · **Feature flag** none declared

The baseline is local P005 at `b2e388b7`. The attachment does not specify a pinned commit. The implementation is `git diff b2e388b7 f932bd47`. The separate prompt contract, module contract, matching floorplan and execution guide were unavailable. The repository page audit and shared report controls supplied the working conventions.

| Baseline | Verified report behavior |
|---|---|
| About showed build facts and the full migration ledger. The heading reported the total, including when the ledger was empty. | Find migrations by ID and inclusive application date. See how many rows match out of the installation total. A genuinely empty ledger and a filtered search with zero matches have distinct messages. |
| The browser displayed timestamps in India Standard Time, but the report did not identify the time zone. | The report labels the time zone, keeps the original timestamps on the time elements, and matches date boundaries to the dates displayed. The controlled fixture covers the instant before and after midnight at both ends of a day. |
| A failed read showed a retry button. | The loading state announces progress, a failed read shows its correlation ID, and a keyboard retry focuses the report heading once data returns. |

## Access and scope

SYSADM can open About from the Technical Console. ITADM can open it directly. PM sees the no-permission state and no menu entry. The API test compares the authorized response to the complete installed migration ledger and checks that the response contains no environment secrets. Filtering is local to this read-only report. The route has no export, approval, numbering, financial-year mutation, outbox event or job action.

## Role and device evidence

Chromium used desktop 1280 × 800, tablet 768 × 1024 touch, and phone 360 × 740 touch. Baseline screenshots show the local installation. Filtered and retry screenshots use synthetic responses.

| Profile | Before · SYSADM | Filtered · SYSADM | Error · ITADM |
|---|---|---|---|
| Desktop | [Baseline](screens/before-desktop.png) | [Report](screens/desktop-filtered.png) | [Retry](screens/desktop-retry.png) |
| Tablet | [Baseline](screens/before-tablet.png) | [Report](screens/tablet-filtered.png) | [Retry](screens/tablet-retry.png) |
| Phone | [Baseline](screens/before-mobile.png) | [Report](screens/mobile-filtered.png) | [Retry](screens/mobile-retry.png) |

The requester approved the P006 visual evidence on 2026-12-03 in this conversation. Revert `f932bd47` to roll back the report change.

The final run passed 15 unit and API checks, 24 About browser checks across all three viewports, and 16 Architecture browser checks on desktop and phone. The production build, TypeScript, scoped lint and all 5,327 route declarations passed. The first browser run found that the report and results region shared an accessible name. The results region now has its own label. [Check results](checks.txt)
