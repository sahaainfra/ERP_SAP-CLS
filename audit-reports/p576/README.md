# P576 Security Incidents

| Route | Role in captures | Company rollout | Pinned baseline |
| --- | --- | --- | --- |
| `/hse/security-incidents` | HSEE | `ff.hse.p1906` | `5b9ac7c6d4a675fcee3d0101f094a51b472419b3` |

| Chromium viewport | Before | After |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

HSEE can read this register. The original page called the incident creation options endpoint for every reader. The detail PDF already had a separate print permission. The list supported saved views, sorting and pagination, but search and page state were lost after opening a record and using Back. The list definition filtered on site code while its response omitted that displayed value.

The updated register follows the shared list address contract, clamps out-of-range pages, and displays the site code used by the server filter. The report form requests its options only with the creation grant and offers retry for a failed lookup. Site and post options respect creation scope. A retry of the same report preserves the original occurrence time and request key. The record still uses the existing investigation, submission and security-manager approval workflow. The record PDF retains its print permission and audit and now shows download progress or an inline error. No generic register export source is registered for security incidents.

The separate prompt contract, module contract and execution guide were unavailable. The page uses the repository UI v3 floorplan, W09 handover and part 19 discovery and completion records. The next checkpoint is owner visual approval of all three captures.

## Verification

Implementation commit `4371e835506f13443b5ef8b9dfae4b0d25a289b8` passed the production build, typecheck, ESLint and whitespace checks. All 73 HSE service tests passed, including filtered incident pagination, company isolation and camp-level export and muster scope. All 15 browser regression cases passed across the two routes, incident reporting, camp, ESG and security. All six final acceptance cases passed across the three viewports. The final cases checked report and download recovery, matched the six-column CSV and both PDF outputs, verified the date change at midnight in India, and followed a retried incident from its original draft through investigation, submission and approval. Role menus, direct links, disabled rollouts, phone filter focus, touch targets and horizontal overflow passed.
