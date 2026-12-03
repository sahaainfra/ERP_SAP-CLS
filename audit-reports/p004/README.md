# P004 Route Registry

**Route** `/admin/security/routes` · **Permission** `core.routes.view` · **Flag** `ff.iam.p0207`

The baseline was GitHub main at `c20e3c61`. The attachment identified no baseline SHA. The scoped implementation is `git diff c20e3c61 9db7e258`. The repository page audit documents this register's existing table exception. The implementation keeps its server-paged list and page-scoped CSV. The separate prompt contract, module contract, floorplan and execution guide were unavailable. The repository audit, list conventions and W02 handover supplied the working scope.

| Profile | Chromium viewport | Baseline | Updated list |
|---|---|---|---|
| Desktop | 1280 × 800 | [Before](screens/before-desktop.png) | [After](screens/desktop-filtered.png) |
| Tablet | 768 × 1024, touch | [Before](screens/before-tablet.png) | [After](screens/tablet-filtered.png) |
| Phone | 360 × 740, touch | [Before](screens/before-mobile.png) | [After](screens/mobile-filtered.png), [filter sheet](screens/mobile-filters.png) |

## Acceptance

- **SYSADM with the flag on.** The Technical Console link opens the registered route. A filtered, descending second page matches server row order, result count and page bounds. The CSV matches the existing column contract and the displayed page byte for byte. Browser Back restores the list state. A search returning zero rows disables export.
- **SYSADM with the flag off and PM with the flag on.** The menu omits the route. Direct navigation shows the flag-off or no-permission state respectively.
- **Keyboard and recovery.** The phone filter sheet opens from the keyboard and Escape restores focus to the opener. The labeled results region is keyboard focusable. Pagination controls meet 44 px and no page-level horizontal overflow was observed. A synthetic service failure shows the correlation ID and the retry restores the registry.
- **ITADM and AUD.** ITADM can run the existing self-test and see refreshed results. AUD can read the registry and has no self-test action. The page exercises a registry read and the existing self-test and has no record editor, saved-view endpoint, numbering, financial-year, job-retry or approval flow.

Visual approval is pending. The screenshots use synthetic companies in throwaway databases. No review or deployment was initiated. Revert implementation commit `9db7e258` to roll back.

The production build, scoped lint, TypeScript and route declaration check passed. The 17 targeted unit/API checks and 51 browser checks passed across the final runs. The first recovery fixture dropped a single request, which the transport retried automatically. The final scenario holds a 503 until the Retry action can be exercised. The Architecture flag test reuses the phone company for any non-desktop profile, so it passed on tablet in a separate database. See [check results](checks.txt) and [tablet self-test](screens/tablet-self-test.png).
