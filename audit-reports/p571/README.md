# P571 Visitor Check-in and Check-out

The visitor gate at `/hse/visitor-gate` uses the form floorplan. The baseline is `7e779a3c` and the implementation is `198725fe`. The registered route requires `hse.visitor.checkin` and company flag `ff.hse.p1906`. The fixture uses a guard. HSEE and CSUP do not have gate access in the standard role templates.

| Scenario | Expected outcome |
| --- | --- |
| Fresh gate | The visitor name and last result are empty. Check-in and registration are disabled. Tab moves from badge to the briefing checkbox. |
| Walk-in | The guard chooses a project, its site, and a host. Registration for another host waits for approval. Only an approved visit can enter. The guard scans the badge for entry and departure. |
| Validation | Required fields are marked. A whitespace-only name leaves registration disabled. A second entry attempt after departure returns the server error and preserves the badge. |
| Interrupted options | The badge section remains usable. Retrying loads the registration choices and preserves the scanned badge. |
| Lost response | The browser discards a successful server response for registration, entry and departure. Retrying returns the original result. The company register contains one visit. |
| Restricted access | HSEE and CSUP cannot enter through the direct URL and have no gate menu entry. Disabling the flag also hides the entry and blocks the guard's direct URL. |

Registration uses its separate create permission. The server continues to enforce site scope, host approval, briefing policy, visitor ID masking, state transitions and audit. Typed visitor details and badge retry state stay in memory. The gate has no export action. The visitor register and its document outputs are separate routes.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The captures use synthetic records. The W03 form pilot, W09 handover and part 19.06 discovery and completion records supplied the available contracts. The separate prompt contract and execution guide were unavailable. Visual approval of the three device captures is pending from the CLS page owner.

## Verification

The production build, TypeScript and ESLint passed. All 70 HSE service tests passed, including visitor scope, host approval, incident escalation, permit issue and overdue actions. All 18 security, camp, ESG and gate browser scenarios passed. All nine gate checks passed again on the final build, followed by three successful top-of-page captures. The preview served the registered route and the guard's options with HTTP 200.

The repository-wide test run stopped after two unrelated admin tests exceeded their 500 ms latency limits under concurrent load. Both passed on a sequential rerun. The rest of that repository-wide run is unverified.
