# P560 · PPE Issue by QR

Route `/hse/ppe-issue` uses `hse.ppe.give` and `ff.hse.p1904`. The baseline is `5a579fa5`. The synthetic company has an HSEE engineer, one site, an active safety helmet with a 365-day replacement cycle, and a worker badge. The site supervisor (CSUP) has view-only PPE access.

| Chromium viewport | Baseline | Updated issue form |
| --- | --- | --- |
| Desktop 1280 × 800 | [Original](baseline/desktop.png) | [Result](result/desktop.png) |
| Tablet 768 × 1024 | [Original](baseline/tablet.png) | [Result](result/tablet.png) |
| Phone 360 × 740 | [Original](baseline/mobile.png) | [Result, scrolled to Issue](result/mobile.png) |

The original form fetched site and catalogue options, posted the issue and then looked up the worker’s holdings. An unknown badge produced a server validation message. Losing a successful response left a retry able to record a replacement. A failed holdings lookup disappeared silently.

The updated form retains the site, item and badge during recovery. An uncertain submission locks those fields and reuses its request key. Once confirmed, the receipt is visible and the badge clears for the next scan. Retrying holdings reads the worker’s record independently. The Issue button scrolls with the form on phone. The site picker applies the same project and site permission as the issue operation.

## Acceptance evidence

- HSEE opens the direct link and menu entry. CSUP sees the permission state and has no menu entry. Turning off the company flag shows the disabled state and removes the HSEE menu entry.
- Required fields are labeled, an untouched or whitespace-only draft cannot submit, and pressing Enter submits a valid draft. An unknown badge focuses the error summary and marks the badge field invalid. An options load failure offers retry. Empty site and item lists explain why issuing is unavailable.
- A lost response after the server commits, followed by a rate-limited retry, retains the same key. Recovery produces one acknowledged QR issue. Retrying a failed holdings lookup has no issue side effect. A deliberate repeat produces one replacement and history records both states.
- The site, item, badge and issue controls measure at least 44 px high. The draft and completed state fit the page width at each tested size. Browser tests use a synthetic badge string. Physical scanner hardware and the device software keyboard were outside the browser fixture.
- This form links to the PPE register. Export and print belong to other routes. The existing safety API tests cover replacement due dates, overdue holdings, returns, events and exit clearance.

The standalone prompt contract, M-HSE contract and execution guide were unavailable in the checkout. The supplied brief, W03 form pilot and part 19.04 discovery and completion records guided the work. On 11 December 2026, the requester approved the P560 desktop, tablet and phone layouts on behalf of the CLS/HSE owner.

Implementation checkpoint `d22e9295`. The production build, TypeScript and scoped ESLint passed. The camp, ESG and safety API suites passed 18 tests. The combined browser run passed nine tests, including P560 at all three sizes. Playwright skipped one duplicate tablet case under the phone project. An intermediate retry test used an incomplete HTTP 429 fixture. The final run used the application's standard error envelope.
