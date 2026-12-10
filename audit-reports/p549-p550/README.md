# Induction and Toolbox Compliance and Request Permit

Baseline `0d8292e94a9c910a289bfc2c4bc7e86dfc5caab8`. Implementation `f52e3bf104a32b5272e93532d1a49f0edcb24a01`.

| Route and role | Desktop 1280 × 800 | Tablet 768 × 1024 | Phone 360 × 740 |
| --- | --- | --- | --- |
| /hse/compliance · HSEE | [Before](p549-desktop-before.png) · [After](p549-desktop-after.png) | [Before](p549-tablet-before.png) · [After](p549-tablet-after.png) | [Before](p549-mobile-before.png) · [After](p549-mobile-after.png) |
| /hse/permit-request · CSUP | [Before](p550-desktop-before.png) · [After](p550-desktop-after.png) | [Before](p550-tablet-before.png) · [After](p550-tablet-after.png) | [Before](p550-mobile-before.png) · [After](p550-mobile-after.png) |

## P549

The report requires `hse.induction.view` and `ff.hse.p1901`. Project choices come from the report service using the viewer’s project and site permissions. The site table reports current workforce induction coverage, expiring inductions, toolbox talk attendance in the selected period, and the overdue indicator. A project without sites displays the empty state. A site without deployments has zero workers and an undefined coverage percentage.

The date fields retain entered values and reject an inverted range. An interrupted query keeps the filters available, hides stale results, and offers Retry. The existing CSV keeps its columns, filename and export audit. An exploratory browser run exposed an export button for HSEE, whose download returned 403. The final page exposes the action to users with `hse.induction.export`. Exported rows must satisfy both view and export scope.

## P550

The form requires `hse.permit.create` and `ff.hse.p1902`. Changing the project clears its site and location. Failed option and people lookups have recovery controls. Typed work details survive a dependent lookup failure. The site supervisor can save a draft or send a complete request when authorized. Issuance remains part of the approval workflow.

An untouched form disables creation. An invalid end time blocks submission. A request with missing worker evidence shows the server error and retains the entered work description. Retrying an identical save in the same form reuses its idempotency key. The browser test dropped a successful creation response, retried, and counted one draft on the server. A second fixture selected a worker, sent a valid request, and reached Submitted.

## Verification and review

Synthetic company and project fixtures exercise menu and direct-link access, financial-role denial and both rollout flags. The permit lifecycle suite exercises issue, required measurements, suspension, resumption and closure with handback. The separate incident and safety suites cover escalation, privacy, overdue actions and independent verification where those workflows own the behavior.

The briefs specify the CLS Form floorplan and record no approved device-specific reference. The separately named prompt and module contracts were unavailable in the checkout. Visual sign-off remains with the HSE module owner. Evidence uses full-page Chromium captures at the stated viewport sizes.

**Result.** All 15 Chromium scenarios passed across the three viewports, including six tests specific to these forms. The three baseline captures passed. All 42 distinct service tests across induction, permits, camp, ESG, incidents and safety passed across the verification runs. The mixed-role export regression initially reused its actor after changing permissions. It passed with a fresh session in test commit `33878830`. The production build, TypeScript and changed-file ESLint passed. Both preview routes returned HTTP 200.
