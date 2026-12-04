# P043 Authentication Policy

The form at `/admin/security/policy` was captured on main commit `c5d7f254558210006a47b2302af35d0e21c0e539`. Implementation commit `74e6c339e06591fbbec94670379573a6435d30c6` shares the existing IAM validation rules with the browser. The available references were the [IAM discovery note](../../docs/erp/DISCOVERY/02.01.md), [IAM completion record](../../docs/erp/COMPLETION/02.01.md) and [W03 form floorplan](../w03/README.md). The standalone prompt contract, module contract and execution guide were unavailable.

## Policy and access

ITADM can open the policy from the menu or by URL with `iam.security.view` and request changes with `iam.security.manage`. AUD can read and export. PM receives the permission state. Disabling the company flag `ff.iam.p0201` hides the menu entry and blocks the direct route.

The page shows effective settings, open-request status and up to 15 policy history entries. A new company receives the defaults and an empty history. Users edit passwords, lockout, MFA, sessions, suspicious sign-ins, notification connectors and SSO. Errors link to the affected fields. Discard restores the saved values. Actions scroll with the form on phones.

Import stages a local draft from a settings object or export envelope. Invalid files preserve existing edits. Export downloads the saved policy and timestamp as authentication-policy.json. The existing export audit helper records this JSON download under the service's CSV format category.

An ITADM request submits the changed fields and reason for SYSADM approval. A SYSADM request requires ITADM approval. The form rechecks the saved version and open-request state before posting. Duplicate submissions share a single in-progress action. A recoverable error keeps the draft and reason available.

## Acceptance results

| ITADM viewport | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Phone](original/mobile.png) | [Phone](updated/mobile.png) |
| 768 × 1024 | [Tablet](original/tablet.png) | [Tablet](updated/tablet.png) |
| 1280 × 800 | [Desktop](original/desktop.png) | [Desktop](updated/desktop.png) |

All 12 route tests passed. They exercised live company defaults, untouched and invalid drafts, error-summary focus, import and export scope, retry, stale versions, duplicate submission, independent approval, audit history, restricted roles and the flag. Network and revision errors used controlled responses. The primary action measured at least 44 px high in every viewport, with no horizontal page overflow.

The production build, TypeScript and scoped ESLint passed. All 66 access, authorization, identity and user-lifecycle tests passed, including scope isolation, onboarding restrictions, suspension, deactivation, role revocation and session expiry. Twelve signed-in browser checks passed on desktop and phone. Nine related SoD and route-checklist checks passed. The checklist skipped the redundant mobile repeat because the desktop project checks all three widths for accessibility and overflow.

## Integration update

The request to complete and merge P041–P043 authorized integration. The nine linked theme and viewport captures are now the stored regression references. The table below records the comparison against the earlier references. Independent module-owner sign-off was not recorded.

## Original visual checkpoint

All nine SUPADM default-policy captures reproduced on the final build. Each exceeded the stored reference's 1% pixel tolerance. The next dependency is module-owner review of the candidates.

| Theme | 360 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| light | [11,560 pixels (4.34%)](themes/admin-security-policy-light-360.png) | [27,278 pixels (3.47%)](themes/admin-security-policy-light-768.png) | [37,193 pixels (3.63%)](themes/admin-security-policy-light-1280.png) |
| dark | [11,447 pixels (4.30%)](themes/admin-security-policy-dark-360.png) | [27,276 pixels (3.47%)](themes/admin-security-policy-dark-768.png) | [37,457 pixels (3.66%)](themes/admin-security-policy-dark-1280.png) |
| high-contrast | [12,843 pixels (4.82%)](themes/admin-security-policy-high-contrast-360.png) | [29,249 pixels (3.72%)](themes/admin-security-policy-high-contrast-768.png) | [40,264 pixels (3.93%)](themes/admin-security-policy-high-contrast-1280.png) |
