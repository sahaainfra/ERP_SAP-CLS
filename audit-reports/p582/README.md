# P582 · Security posts and checkpoints

The acceptance route is `/hse/security-posts`, with role `SECSUP`, permission `hse.security_post.view` and company flag `ff.hse.p1906`. The authorized role opened the menu entry and direct link. The denied-role and disabled-flag scenarios checked both entry points.

The security supervisor sees the North gate post. The register supplies its site code and three required guards to the standard list columns. The supervisor opens the row action, adds the North entry checkpoint and receives its QR token. On the phone that action is available from the post card.

Creating posts remains a security manager action. The creation form only offers authorized sites in active projects. The server checks the post, site and edit permission when creating a checkpoint. The existing security workflow covers patrol scanning, the guard roster, visitor gate approval and security incidents.

## Chromium evidence

| Viewport | Baseline | Verified build | Result |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | [Before](desktop-before.png) | [After](desktop-after.png) | Pass |
| Tablet 768 × 1024 | [Before](tablet-before.png) | [After](tablet-after.png) | Pass |
| Phone 360 × 740 | [Before](mobile-before.png) | [After](mobile-after.png) | Pass |

Baseline `8200b2e023bc94dad7fd9d5ab856c01e4219a678`. Verified revision `748258cbfbfc9b7abc563caf58cf72f2ec248ce2`.

The combined run passed 30 Chromium cases across these three routes and the camp, ESG, security, batching and costing workflows. The HSE and RMC service run passed 92 tests. A final rerun of the three directly affected service suites passed 22 tests. The production build, TypeScript, ESLint and diff checks passed.

The supplied brief and the repository floorplan and handover guided review. The separate prompt contract and execution guide were unavailable in this checkout. Visual approval is pending the module owner's review of these captures.
