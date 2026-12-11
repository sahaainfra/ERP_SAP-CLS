# P579 · Room and Bed Allocation

The route `/hse/camp-allocation` uses the CLS list report and a bed board. Baseline `35b3b88d0c0e59d5d09c50951853e2e5d886b46c` includes the preceding camp setup changes. Implementation `4c859041965fc57436918c7b0633fff7412d9315` uses the existing `hse.allocation.view` permission and `ff.hse.p1907` company flag.

| Scenario | Expected behavior |
| --- | --- |
| Bed board | The supervisor chooses a camp and sees both beds in room A-101. An empty camp has a distinct message. Retrying a failed board request retains the chosen camp. |
| Assignment | Selecting a free bed focuses the worker badge field. An unknown badge produces a validation error. A valid badge creates one allocation. Check-in, checkout and cancellation use the existing server actions. |
| Interrupted writes | The browser drops a successful assignment, check-in or checkout response. Retrying confirms the original operation. The fixture ends with one checked-out allocation and one subsequent cancelled allocation. |
| Register | On page 2 of 26 checked-out rows, BED-26 shows Resident 26. Back restores the camp, filter, sort and page. Desktop saves a named view. The phone filter sheet supports keyboard focus and Escape. |
| Access | WSUP sees authorized actions. HSEE can read a resident's allocation but cannot assign or check in a worker. GUARD has neither the menu entry nor direct access. Turning off the company flag blocks the direct link and hides the supervisor's entry. |
| Project scope | A supervisor scoped to one project sees only its allocations. Company-wide camp visibility alone does not grant access to outside residents. Adding company-wide allocation viewing allows reads in both projects while editing stays limited to the assigned project. |

The camp choice selects the bed board. The register keeps its own filters across the camps the user can access. It has no registered list export, bulk action or allocation detail route. Occupancy CSV and muster PDF remain on their own routes.

## Screenshots

Each pair shows the same synthetic two-bed North camp with the WSUP role. The captures show the full page.

| Chromium viewport | Baseline | Implementation |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) |
| Tablet · 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) |
| Phone · 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) |

The supplied brief, W09 handover and CLS list floorplan provided the available acceptance criteria. The separate prompt and M-HSE contract files were unavailable. Visual sign-off is pending owner review of the captures.

## Verification

All 15 browser cases passed across desktop, tablet and phone, including nine P579 cases. All three baseline captures and all 13 camp and ESG service tests passed. The extended mixed-grant test passed after refreshing the fixture identity to pick up its new role. The production build, TypeScript and targeted ESLint checks passed. The preview returned HTTP 200 for the allocation route.
