# Prompt 17 · Visual review record

**Pending independent review.** No reviewer or approval is recorded. Keep this change out of main until [the review procedure](../E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot) and all required checks have completed.

[Image inventory](UI-LIGHT-17-images.csv) · [PNG proposal](https://github.com/sahaainfra/ERP_SAP-CLS/commit/f9d939a10a127a242dcd43f83bea52c85a9dab07) · [Verification notes](../../../NOTES-ui.md)

The inventory lists 44 routes × 3 themes × 3 widths × 2 Playwright projects. The desktop project changes 396 existing images. The tablet project adds 396, including its own 360 and 1280 px captures. The spec sets the widths itself and skips the mobile project. The existing 1% tolerance and masks are unchanged.

All 792 proposal files were checked against their inventory SHA-256, decoded and checked for size and nonblank content. The developer reviewed contact sheets for light, dark and high contrast. On volatile pages the regression images intentionally hide changing content. Use the unmasked route captures and functional tests as well. A new tablet reference has no prior tablet baseline.

A second person must compare each image at 100% in the pull request, including the masked regions' boundaries, navigation, phone actions, truncated text and headings. The approving GitHub review must identify the light, dark and high-contrast images. Record the reviewed commit, reviewer and review URL here after approval. If an image needs correction, explain it and retain the original proposal in history.

## Developer verification

[PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) names all 792 files. After resolving the desktop Connectors toolbar height, all 396 desktop and 396 tablet comparisons passed against the unchanged proposal. The separate unmasked review covered 132 before/after route pairs. See NOTES-ui.md for captures, timeouts and retries. Independent approval is still pending.

### Verification after reconciling both checkpoints

Rechecked all 792 hashes. With updates disabled, each project passed all 396 comparisons. This includes the previously unstable high-contrast Connectors toolbar at 1280 px. The 132 unmasked captures and their earlier counterparts are separate from these proposals. The guide uses overlapping sections in addition to the first screen. After the File Storage dialog transition correction, all 18 comparisons for that route passed again and its three unmasked PNGs matched their earlier hashes. No proposed PNG, mask or tolerance changed.

The [local test mapping](UI-LIGHT-17-shard-coverage.csv) covers all 513 project cases in 46 specs, using discovery across the eight CI shards. Full titles distinguish the two mobile role checks at p011-numbering.spec.js line 79. Desktop passed 168 and skipped three, tablet passed 167 and skipped four, mobile passed 148 and skipped 23. The skips follow project conditions. The mapping shows the latest applicable result for each case. File Storage includes a focused rerun after fixing an initial mobile axe contrast failure. The crawl verified the registry coverage assertion. The 44-route axe sweep recorded no violations. All 39 small native checkboxes had associated labels at least 44 px in both dimensions.

These local results supplement the machine checks. GitHub Actions runs the full product and the review procedure requires another person to examine each proposal at native size.

## Local coverage · 16 December 2026

The tick records that a route was opened and checked locally. Each row covers three unmasked before/after pairs, six combinations of locale and width, 18 automated comparisons and a 360 px accessibility scan. The number of mapped specs includes shared suites. The 44 routes map to 46 distinct specs. Profile skips and separate Route Registry retries are detailed in [the handoff](../../../HANDOFF.md). The generated coverage report is ignored by Git. These results do not grant visual approval or clear CI.

| Module | Route | Local UI checks | Mapped specs |
|---|---|:---:|---:|
| core | `/admin/feature-flags` | ✓ | 10 |
| core | `/admin/audit` | ✓ | 7 |
| core | `/admin/security-events` | ✓ | 7 |
| core | `/admin/security/routes` | ✓ | 8 |
| core | `/admin/security/settings` | ✓ | 8 |
| core | `/admin/about` | ✓ | 17 |
| core | `/admin/data-health` | ✓ | 7 |
| core | `/admin/architecture` | ✓ | 7 |
| core | `/admin/company-settings` | ✓ | 7 |
| core | `/admin/financial-years` | ✓ | 7 |
| core | `/admin/numbering` | ✓ | 8 |
| core | `/admin/parameters` | ✓ | 7 |
| core | `/admin/holidays` | ✓ | 8 |
| core | `/admin/operations` | ✓ | 8 |
| core | `/admin/operations/health` | ✓ | 7 |
| core | `/admin/integrations` | ✓ | 8 |
| core | `/admin/integrations/connector` | ✓ | 7 |
| core | `/admin/integrations/log` | ✓ | 7 |
| core | `/admin/operations/dead-letters` | ✓ | 7 |
| core | `/admin/operations/jobs` | ✓ | 6 |
| core | `/admin/operations/schedules` | ✓ | 7 |
| core | `/admin/file-storage` | ✓ | 8 |
| core | `/admin/sample-documents` | ✓ | 8 |
| core | `/admin/formulas` | ✓ | 8 |
| core | `/admin/formulas/shadow` | ✓ | 7 |
| core | `/admin/sample-bills` | ✓ | 9 |
| core | `/admin/approvals` | ✓ | 9 |
| msg | `/collab/messages` | ✓ | 17 |
| msg | `/collab/call` | ✓ | 8 |
| msg | `/admin/messaging` | ✓ | 9 |
| msg | `/collab/safety-number` | ✓ | 9 |
| msg | `/admin/secure-messaging` | ✓ | 9 |
| msg | `/admin/licences` | ✓ | 9 |
| msg | `/collab/center` | ✓ | 9 |
| msg | `/collab/acknowledgements` | ✓ | 8 |
| msg | `/collab/instructions` | ✓ | 9 |
| msg | `/collab/announcements` | ✓ | 9 |
| msg | `/collab/announcements/new` | ✓ | 9 |
| msg | `/admin/auto-groups` | ✓ | 9 |
| msg | `/collab/messages/new` | ✓ | 9 |
| pol | `/collab/policies` | ✓ | 9 |
| pol | `/collab/policies/edit` | ✓ | 9 |
| pol | `/collab/my-policies` | ✓ | 9 |
| pol | `/admin/policy-drafts` | ✓ | 9 |
