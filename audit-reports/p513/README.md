# P513 — Resource Capacity Heat-map

The W08 plant report at `/plant/capacity` requires `plant.capacity.view` and the enabled flag `ff.plant.p1708`. Baseline commit `8b15d8c2`. Implementation and test commit `3cf23d1b`.

## Report and fixture

PLANTMGR can read the heat-map and rebuild the snapshot. The report reads `GET /plant/capacity/heatmap` with the selected resource type and week count. Rebuild uses the existing `POST /plant/capacity/refresh` action. The resource plan and shortage reports have their own routes. The comparable CSV comes from Shortage and Surplus.

Two synthetic projects share a trade. The approved schedule requires ten masons per week in project A, which has four deployed. Project B has twelve deployed and no demand. For eight weeks the report must show 48 person-weeks short, 96 person-weeks surplus and one project/resource row with a shortage. The linked CSV must carry eight project-A rows, one per Monday, each with demand 10, supply 4, shortage 6 and surplus elsewhere 12. The separate service fixture exercises equipment demand and machine availability, including the free pool.

Week headings use the server's Monday dates with the year. Each cell shows demand and supply with its balance. Pool quantities are available supply. The backend excludes them from both project totals. The report keeps its filters mounted through loading and request failures.

| Chromium viewport | Original | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

## Acceptance coverage

- PLANTMGR opens the direct route. Check the default eight weeks, the first and last Mondays of a 26-week view, and the reduced shortage of 24 person-weeks after choosing four weeks.
- Interrupt heat-map reads through automatic retries. Keep the chosen horizon visible, restore the connection and retry. Verify that switching to an empty plant fleet shows machine-week units and that a permitted rebuild reports success.
- Check visible button, link and filter dimensions, page overflow and Tab navigation into the results region.
- AUD has the menu entry and read access. Its page omits the rebuild action. SK is denied at the direct link and lacks the menu entry. A second company sees an empty grid. PLANTMGR supplies the acceptance identity because operators have no separate sign-in in this role model.
- The service suite also checks feature-flag denial, prohibited refresh, scope isolation and free-pool quantities. The capacity page only reads projected demand and supply and requests a snapshot rebuild. Meter changes, evidence collection, fuel calculations and daily-log approval belong to their source workflows.

## Review

Visual approval is pending. No approved device reference was supplied. The named prompt contract, module contract, report floorplan and execution guide were unavailable in this checkout. The attachment, existing report components and adjacent W08 checkpoints supplied the implementation guidance.

A development React build reported duplicate MASON option keys on the linked Resource Plans page. Its resource options can include two labels for one trade key across demand and supply. The module owner can reproduce this with the two-project fixture, then verify that one selectable option per trade preserves the original resource key through evaluation and submission.

**Verified result.** The production bundle passed the capacity and allocation workflows at all three listed sizes (6 of 6). The capacity and allocation service suites passed 10 of 10. TypeScript and scoped ESLint passed. The preview served the production entry point on port 3000.
