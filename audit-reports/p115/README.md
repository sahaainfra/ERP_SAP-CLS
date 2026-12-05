# P115 Import Template Designer

The registered route is `/admin/import-templates`. Viewing it requires `xl.template.view`, proposing a change requires `xl.template.edit`, and the company flag is `ff.eng.p0413`. The page edits the labels, help text, instructions and chunk settings of each import template, and can make a column required. A change takes effect only after a second person approves it.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

Baseline commit `d86122569ee93a08c61b966e4c56036239ce549b`. Implementation commit `c5ca51e2`.

## Route behavior

In the baseline, the form was rebuilt from the server copy every time the designer data reloaded, so what the person had typed was lost. Send was available for a change identical to the template in force. The server's per-column errors (a label starting with `=`, two columns sharing a label) appeared only as "Please correct the highlighted fields", with no field highlighted. A cleared chunk size was sent as 0, and each retry used a fresh idempotency key. The required checkboxes were about 13 px.

In the updated form, the template in force fills the form only when the import or its active version changes. On a conflict or a lost answer, the form refetches and keeps the person's values. An untouched draft cannot be sent and explains why. Client checks mirror the server rules, and a focused error summary links to each label, the columns table, the chunk size and the reason. Retrying the same change reuses its idempotency key. The page shows the registering module, the version in force and the row limit. A viewer without the edit right reads a read-only note. The server still governs validation, maker-checker, audit and company scope, and the request body is unchanged.

## Acceptance checks

- **Maker (SYSADM `p115-maker`).** Opened the page from the role menu. An untouched draft with a reason kept Send disabled. A label `=Name`, a duplicate label `code` and chunk size 3 produced a focused summary. Its links move focus to the field, and every typed value stayed. One valid change was sent with its response dropped. The page recovered the outcome, and the server holds exactly one PENDING version.
- **Conflict.** A second maker's page, opened before the first change was sent, received the "already waiting for approval" conflict. Their typed label was kept, and the pending notice appeared.
- **Approver (DIR `p115-approver`).** Saw the read-only note and no Send. **Return** recorded version 1 as Rejected. The maker **resubmitted**, and **approval** activated version 2 with the new label and required grade. The history reads `[2 ACTIVE, 1 REJECTED]`.
- **Unrelated requester (EMP).** Received the permission screen and had no menu entry. Switching off the company flag gated both the deep link and the menu.
- **Accessibility.** At all three sizes there was no horizontal overflow. Buttons, selects, text inputs, links and the checkbox labels measure at least 44 × 44 CSS pixels, and the scoped WCAG 2/2.1 A and AA axe scan found zero violations.

## For the module owner

- The workflow hooks record **return** and **cancel** as `REJECTED`, so the history cannot tell a returned change from a rejected one. A distinct status would need a server change and its own acceptance plan.
- Delegation and escalation belong to the shared workflow engine and are not exercised by this route.

The brief, the repository's part 04.13 records and the existing Form floorplan supplied the reference. The separately named prompt contract, M-ENG contract and execution guide were unavailable. Visual approval is pending a page-owner review against an approved device reference.

Verification ran on Node 24 with Chromium (`playwright.local.config.js`). The production build, TypeScript and changed-file ESLint passed. The selected unit and API tests passed 34 of 34 (`documents`, `eng-pack37`, `excel`, `offline`, `offline-scope`). In `e2e/excel.spec.js`, 9 cases passed and 3 mobile-project repeats were skipped, because those scenarios already cover all three viewports.
