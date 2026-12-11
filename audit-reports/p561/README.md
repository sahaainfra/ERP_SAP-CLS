# P561 · PPE Register by Person

The baseline for `/hse/ppe-register` is `8ab059f0`. The route requires `hse.ppe.view` and the company flag `ff.hse.p1904`. Chromium used two synthetic workers issued the same catalogue helmet in one company. The screenshots show the HSEE role.

| Device | Original | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Baseline](baseline/desktop.png) | [Result](result/desktop.png) |
| Tablet 768 × 1024 | [Baseline](baseline/tablet.png) | [Result](result/tablet.png) |
| Phone 360 × 740 | [Baseline](baseline/mobile.png) | [Result, scrolled to cards](result/mobile.png) |

## Register and return checks

- The list definition expected person, code and site fields that the original response did not populate. The response now supplies those columns alongside its existing fields. Each phone card also identifies its issue number.
- Search, sort and status filters survive a trip to the issue form and Back. The register has no individual issue-detail route. The checks cover an empty search, saved view creation, an out-of-range page, and the mobile filter sheet’s Escape and focus behavior. The shared list component has an opt-in page correction used by this register.
- Both HSEE and CSUP can open the register from its menu and direct URL. HSEE can issue and return equipment. CSUP has neither action and the server denies a CSUP return. XSUB cannot open the register. Switching off the flag removes the HSEE menu entry and direct access.
- Return uses the existing GOOD condition. Losing the response after the server commits and retrying confirms the same return. The status filter then removes the returned row. The service tests verify one audit entry, 26 issued rows becoming 25, the page count changing from two to one, and cross-company isolation. The existing safety tests cover replacements, overdue holdings, returns and exit clearance.
- The issue link and return controls meet the 44 px checks. The error summary receives focus on a failed return. The browser suite checks horizontal fit across the three sizes.

## Export decision

The baseline shell reports this list as unexportable. Its frontend endpoint and `hse.ppe.export` permission exist, but the server has no registered export source for this list. The page also has no print, approval or bulk action. These capabilities remain outside P561.

If the module owner commissions an export, agree on the person fields and formats first. Acceptance should verify filtered and selected rows across page boundaries, the intersection of view and export scopes, cross-company isolation, the feature flag, and the personal-data export audit.

The supplied brief, W03 list pilot and part 19.04 records provided the local references. The separate prompt contract, M-HSE contract and execution guide were unavailable. On 11 December 2026, the requester approved the P561 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation checkpoint `115a1769`. The production build, TypeScript and scoped ESLint passed. The camp, ESG and safety suites passed all 19 API tests. The combined browser run passed nine tests with one duplicate tablet run skipped under the mobile project.
