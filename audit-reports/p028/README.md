# P028 Welcome

Route `/welcome` belongs to W02 / M-IAM and uses the Report floorplan. Baseline `19f289c4359ed8e320990cbae559533081b96a93`. Implementation `8ce3108b0fad1bcd2e4f71b6c3065012ce342528`. The checkout contains the W02 handover, UI audit and W03 report references. The standalone Prompt Contract, M-IAM contract and execution guide were unavailable.

## Who sees Welcome

The registry declares an onboarding-only route with the company flag `ff.iam.p0203` and no separate page permission. The active acceptance fixture signed in through IAM with no approved roles. ITADM served as the assigned-role comparison. A direct visit took ITADM to Home and its menu omitted Welcome. With the flag enabled, an onboarding user who visited Users returned to Welcome. The restricted menu contained Welcome, My Profile, Security & MFA and My Sessions. Disabling the company flag hid the menu entry and displayed the feature-disabled state on the direct route.

The greeting reads the signed-in person's display name from GET `/api/v1/iam/me`. The three ordered steps explain onboarding. They are guidance and do not claim to report the state of a submitted approval request. The page has no date range, aggregated records, file outputs or mutation actions. Profile and security links open their existing routes.

## Device evidence

| Signed-in onboarding fixture | Baseline | Candidate |
| --- | --- | --- |
| Desktop 1280 × 800 | [Original](screens/before-desktop.png) | [Updated](screens/after-desktop.png) |
| Tablet 768 × 1024 | [Original](screens/before-tablet.png) | [Updated](screens/after-tablet.png) |
| Phone 360 × 740 | [Original](screens/before-mobile.png) | [Updated](screens/after-mobile.png) |

The original profile link measured 18 px tall on each viewport. The candidate gives both destinations 44 px targets, supports keyboard activation and browser Back, and keeps onboarding instructions available while the personal greeting loads or its request fails. The recovery test delays the profile read, injects a 503 with a correlation ID, then retries against the real signed-in profile.

## Verification

All 12 route scenarios passed on Chromium. At each viewport the signed-in test checked both destinations, keyboard focus, Back, horizontal overflow and axe in the main content. No serious or critical violations were reported. A second scenario verified loading, failure and retry. The remaining two checked the company flag and assigned-role access. The generic super-administrator crawl and screenshot suite explicitly exclude onboarding-only routes, so these checks used the real onboarding shell. Visual approval is pending for the six device captures. There is no approved page/device reference to score.

Production build, type check, scoped lint, 5,327 route declarations and all 55 access-client, authorization, IAM and user service checks passed. These cover session expiry, suspension and deactivation, role revocation back into onboarding, approval audit and company or project scope. The related browser suites also exercised invitation acceptance, approved-role access without another sign-in, segregation of duties and single-project access.

Of 14 related browser tests, 13 passed. The mobile Users management test timed out on the Email checkbox under Choose columns at 30 seconds. An independent run at the pinned baseline reproduced the same failure, and the candidate also timed out with a 75-second limit. This affects the separate Users route. Its column chooser needs follow-up by the Users page owner.
