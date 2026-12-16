# Prompt 17 · Visual review record

**Pending independent review.** No reviewer or approval is recorded. Keep this change out of main until [the review procedure](../E2E_EVIDENCE.md#3-visual-baselines-tohavescreenshot) and all required checks have completed.

[Image inventory](UI-LIGHT-17-images.csv) · [PNG proposal](https://github.com/sahaainfra/ERP_SAP-CLS/commit/f9d939a10a127a242dcd43f83bea52c85a9dab07) · [Verification notes](../../../NOTES-ui.md)

The inventory lists 44 routes × 3 themes × 3 widths × 2 Playwright projects. The desktop project changes 396 existing images. The tablet project adds 396, including its own 360 and 1280 px captures. The spec sets the widths itself and skips the mobile project. The existing 1% tolerance and masks are unchanged.

All 792 proposal files were checked against their inventory SHA-256, decoded and checked for size and nonblank content. The developer reviewed contact sheets for light, dark and high contrast. On volatile pages the regression images intentionally hide changing content. Use the unmasked route captures and functional tests as well. A new tablet reference has no prior tablet baseline.

A second person must compare each image at 100% in the pull request, including the masked regions' boundaries, navigation, phone actions, truncated text and headings. The approving GitHub review must identify the light, dark and high-contrast images. Record the reviewed commit, reviewer and review URL here after approval. If an image needs correction, explain it and retain the original proposal in history.

## Developer verification

[Draft PR #168](https://github.com/sahaainfra/ERP_SAP-CLS/pull/168) names all 792 files. After resolving the desktop Connectors toolbar height, all 396 desktop and 396 tablet comparisons passed against the unchanged proposal. The separate unmasked review covered 132 before/after route pairs. See NOTES-ui.md for captures, timeouts and retries. Independent approval is still pending.
