# P108–P110 document administration

Baseline commit `78bc36e`. The screenshots use the SYSADM role in an isolated fixture company. The editor displays version 1 of the shared tax invoice format. The comparison uses the repository’s [desktop Form reference](../w03/floorplans/form-SYSADM-desktop.png) and [mobile Form reference](../w03/floorplans/form-SYSADM-mobile.png). The standalone prompt contract, M-ENG contract and execution guide referenced by the briefs were unavailable in the checkout.

| Route | Desktop 1280 × 800 | Tablet 768 × 1024 | Phone 360 × 740 |
| --- | --- | --- | --- |
| Document Types & Folder Templates | [Before](before-types-1280.png) · [After](after-types-1280.png) | [Before](before-types-768.png) · [After](after-types-768.png) | [Before](before-types-360.png) · [After](after-types-360.png) |
| Templates | [Before](before-library-1280.png) · [After](after-library-1280.png) | [Before](before-library-768.png) · [After](after-library-768.png) | [Before](before-library-360.png) · [After](after-library-360.png) |
| Template Editor | [Before](before-editor-1280.png) · [After](after-editor-1280.png) | [Before](before-editor-768.png) · [After](after-editor-768.png) | [Before](before-editor-360.png) · [After](after-editor-360.png) |

## Behavior

- P108 at `/admin/document-types` requires `doc.config.view` and flag `ff.eng.p0410`. The page offers Retry after a failed configuration read. The maker must change a setting and enter a reason before proposing it. Controls lock while the proposal is sending or waiting for approval. Phone cards show each field’s label.
- P109 at `/admin/templates` requires `tpl.template.view` and flag `ff.eng.p0411`. A failed library query preserves the selected document type. The milestone form shows progress and holds its submitted choices while saving. Rule edits retain the existing `tpl.rule.edit` permission.
- P110 at `/admin/templates/editor` uses the same view permission and flag. The editor keeps draft state within the open template and uses the version originally loaded for updates. Submission is available after saving and validating the current draft. The standard HTML is seeded once for a newly selected document type. The read-only variable list can be scrolled with the keyboard.

The server regression run passed all 56 tests in the template, template-scope, document, engineering, workflow and Excel suites. These cover maker-checker approval, versioned access, project scope, PDF generation, delivery, workflow decisions and import/export validation.

Implementation commit `0c16f6c03d209da7dc62be86b3bfa0724acb966f` passed the production build, typecheck, targeted lint and whitespace checks. The final document, engineering and template Playwright suites passed 15 tests. One mobile repetition was skipped because that scenario checks the three sizes itself. The route scenario also passed independently, including EMP denial, menu and direct navigation, feature flags, retry, empty results and untouched configuration.

The first accessibility runs found scrolling regions in the template variable list and PDF preview that a keyboard user could not focus. Both now accept keyboard focus. All nine final scans of route content found zero serious or critical WCAG 2 A/AA or 2.1 A/AA violations. The primary sampled controls met the 44px height target. No page overflow was observed. The reviewer approved all three routes at desktop, tablet and phone sizes.
