# P577 Camp Occupancy

| Route | Role in captures | Company rollout | Pinned baseline |
| --- | --- | --- | --- |
| `/hse/camp` | HSEE | `ff.hse.p1907` | `5b9ac7c6d4a675fcee3d0101f094a51b472419b3` |

| Chromium viewport | Before | After |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The original report showed all active camps visible to the reader and linked to muster, setup, allocation, meals and inspections. The occupancy CSV existed in the service. Its route accepted no camp filter, and the page offered no download. The read-only report now uses the existing camp filter and gives each result a server timestamp displayed in India Standard Time. Figures describe current allocations, with occupied beds including allocated and checked-in residents. The distinct in-camp count includes checked-in residents only. Historical occupancy is outside the source data contract.

The camp selection is in the URL and remains available through failed report requests. The six-column CSV uses the same camp filter and intersects camp visibility with the allocation export grant. The camp muster and its PDF also require the muster grant for that specific camp. Related pages follow their existing permissions. The fixture has four beds, one occupied bed, three free beds, 25% occupancy and one checked-in resident. An active camp with zero beds and a company with no camps exercise separate empty states.

The separate prompt contract, module contract and execution guide were unavailable. The page uses the repository UI v3 floorplan, W09 handover and part 19 discovery and completion records. The next checkpoint is owner visual approval of all three captures.

## Verification

Implementation commit `4371e835506f13443b5ef8b9dfae4b0d25a289b8` passed the production build, typecheck, ESLint and whitespace checks. All 73 HSE service tests passed, including filtered incident pagination, company isolation and camp-level export and muster scope. All 15 browser regression cases passed across the two routes, incident reporting, camp, ESG and security. All six final acceptance cases passed across the three viewports. The final cases checked report and download recovery, matched the six-column CSV and both PDF outputs, verified the date change at midnight in India, and followed a retried incident from its original draft through investigation, submission and approval. Role menus, direct links, disabled rollouts, phone filter focus, touch targets and horizontal overflow passed.
