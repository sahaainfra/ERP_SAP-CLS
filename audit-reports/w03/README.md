# W03 responsive shell handover

W03 is stacked on W02 at 9670876. The implementation commit is f2e6f3e. The user approved the six pilot pages. Test setup used the repository's component galleries, synthetic company fixtures, local Chromium configuration and a disposable checkout. The separate prompt contract, audit catalogue, execution guide and account handover template were unavailable.

| Baseline | Fixed control |
| --- | --- |
| The migration tracker had 755 rows for 756 client routes. Governed Reports was missing, and the generated UI audit failed its freshness check. | The tracker API, generated audit and client inventory now cover all 756 routes. The regression command checks audit freshness. |
| The PostgreSQL schema baseline predated a budget alerts table already present on the parent branch. | Regenerating the baseline includes that existing table and indexes. The W03 migration itself adds one tracker row. |

## Pilot fixtures

| Floorplan | Role and route | Screenshots |
| --- | --- | --- |
| List | PM, Sample Material Requests | [Desktop](floorplans/list-PM-desktop.png) · [Phone](floorplans/list-PM-mobile.png) |
| Object | PM, submitted sample request | [Desktop](floorplans/object-PM-desktop.png) · [Phone](floorplans/object-PM-mobile.png) |
| Form | SYSADM, Form Components | [Desktop](floorplans/form-SYSADM-desktop.png) · [Phone](floorplans/form-SYSADM-mobile.png) |
| Overview | PM, Requests Overview | [Desktop](floorplans/overview-PM-desktop.png) · [Phone](floorplans/overview-PM-mobile.png) |
| Worklist | PM, My Approvals | [Desktop](floorplans/worklist-PM-desktop.png) · [Phone](floorplans/worklist-PM-mobile.png) |
| Report | ITADM, Screen Migration Tracker | [Desktop](floorplans/report-ITADM-desktop.png) · [Phone](floorplans/report-ITADM-mobile.png) |

Each pilot checks page identity, horizontal fit and serious or critical WCAG 2.1 A/AA findings. The phone viewport is 360×740 and the desktop viewport is 1280×800. Gallery checks also cover light, dark and high-contrast themes. Phone menu checks cover opening, focus transfer, Escape and link selection.

## Integration and rollback

Review W02 before integrating the stacked W03 diff. The migration records the page as MIGRATED; independent owner verification remains a separate tracker action. Rollback uses migration 488's down script for the W03 seed and a revert of the associated application and audit changes. Preserve any subsequent reviewer edits to the tracker entry before rolling back. The repeated migration and rollback control preserved an independently seeded record.

See checks.txt for test results and the Git object IDs of the baseline fixtures.
