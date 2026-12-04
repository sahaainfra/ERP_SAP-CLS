# P031 My Sessions & Devices

Implementation `4064b470` on `p031/account-sessions` follows GitHub main at `7f3b2790`. The brief supplied no pinned revision. The standalone prompt contract, M-IAM contract, execution guide and form floorplan were unavailable. The repository UI audit classifies this page as a migrated Form. This change reuses its shared dialog, validation fields, single-action guard and error states.

## Acceptance

| Workflow at `/account/sessions` | Result |
|---|---|
| Menu and direct entry | ITADM completed MFA, opened the route directly and returned through the account menu. The account route is available to authenticated users including onboarding users. Its feature flag is `ff.iam.p0201`. |
| Session and device ownership | The UI identified the current session. A field user signed out another browser, signed out all other sessions, forgot an unremembered device and signed out the current session. The API suite checks other users’ sessions, company boundaries, expiry, suspension, deactivation and the feature flag. The authorization suite checks scoped grants and role removal. |
| Device PIN | The account’s MFA requirement disables PIN setup even when a device is remembered. For an eligible user the dialog opens focused, cancels cleanly, rejects malformed and weak PINs, preserves the masked value after a failed save, and clears the field after a successful submission. A delayed submission sent one write. |
| Read recovery | Onboarding users could read their sessions. A simulated device service failure displayed its correlation ID while current-session data stayed visible. Retrying the device query and empty sign-in history produced separate empty states. |
| Operation scope | The page reads current-account sessions, devices and recent sign-ins. The existing IAM services handle session revocation, forgetting devices and setting PINs. The page has no export or approval action. |

## ITADM evidence

| Chromium viewport | Original | Updated |
|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

Visual sign-off is pending. The owner can review these three comparisons. [Verification results](checks.txt)
