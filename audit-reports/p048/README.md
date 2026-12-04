# P048 · Login History

**Route** `/admin/security/login-history`

**Pinned baseline** `60f45cf10e16c0d6925d3fc793a91b8235e0c115`

**Implementation** `89512c19ec3e4a0179ac2cadf1f6e89100e4b9f3`

On all three viewports, the original page kept Export CSV enabled after ITADM requested page two while the browser still held page one's events. It also inferred the audit row count from CSV line breaks, so a single note spanning two lines counted as two rows. The updated page waits for a successful read of the requested page and records the number of exported events.

## Route contract

The registered menu entry and direct link require `iam.security.view` and company flag `ff.iam.p0201`. ITADM holds the management permission. AUD can read, while PM is denied. The three tabs call the existing IAM admin endpoints for login events, active sessions and users. The event query includes events of the selected company and unassigned events, as defined by the server. Sessions and user administration are company scoped.

History keeps the original newest-first ordering, free-text search, exact username, result and date filters. CSV contains the current page's seven columns with IST timestamps. Sessions permits force sign-out of a single session. Users permits unlock and sign-out everywhere according to permission and record state. These actions keep their confirmation dialog, reason, API and audit behavior.

The tab, page and filters are URL-backed. Browser Back restores the report after a visit to Authentication Policy. Phone filters open in the shared sheet. All three tables have named, keyboard-focusable regions. Arrow keys, Home and End navigate the tab list.

## Verification

| Scenario | Expected outcome |
| --- | --- |
| Paging and scope | A synthetic company has 26 matching events, with 25 on page one and one on page two. An identically named event from another company is excluded. A page beyond the end resolves to the last page. |
| Loading, error and export | A delayed request disables Export CSV. A 503 shows its correlation ID, and retry recovers the requested page. The download test compares the filename and exact CSV bytes, including a multiline field. The sensitive-export audit records one row and the active page and query. |
| Navigation and empty results | Back restores the query and page. The Users tab survives reload. An unmatched history search shows No sign-in activity and disables export. Keyboard interaction preserves focus and search meets the 44-pixel target. |
| Permissions and state | ITADM can open the menu and route. PM and a flag-disabled company cannot. AUD's administrative action is disabled. ITADM signs a synthetic user out of both sessions. The history records a forced sign-out and the Users action becomes unavailable. |
| Existing workflows | Signed-in tests cover detection of suspicious activity, force sign-out, and unlocking a locked account. IAM and user tests cover authorization, onboarding, suspension, deactivation and expiry. |

## Device evidence

| ITADM viewport | Original | Updated |
| --- | --- | --- |
| Desktop · 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/after-desktop.png) |
| Tablet · 768 × 1024 | [Before](screens/before-tablet.png) | [After](screens/after-tablet.png) |
| Phone · 360 × 740 | [Before](screens/before-mobile.png) | [After](screens/after-mobile.png) |

The reference material was the P048 brief, the repository's W03 list floorplan and the [IAM sign-in completion record](../../docs/erp/COMPLETION/02.01.md). Standalone prompt, M-IAM and execution-guide files could not be located. The supplied brief identifies no approved device reference.

The repository's visual suite masks volatile login-history content and compares the page frame. At 360 and 768 pixels the frame passed in light, dark and high-contrast themes. At 1280 pixels all three themes exceeded the 1% tolerance on both the baseline and candidate. Page-owner review of the populated ITADM captures is the remaining visual dependency.

**Final results.** Nine route cases, 55 IAM and access tests, and 23 related browser checks passed. The route crawl checked accessibility and overflow at all three widths and skipped its duplicate mobile run. The production build, type check, scoped ESLint and 5,327 route declarations passed. Earlier mobile sign-in runs stopped during MFA setup or when a repeated CAPTCHA question failed the existing test's text-change assertion. All five mobile sign-in cases passed on the fresh fixture rerun. The final focused test revision is `4ef6c548878dfe154fa4b0c60305633d1fb69987`.
