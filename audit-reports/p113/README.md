# P113 Import Center

The registered route is `/import`. It requires `xl.import.use` and company flag `ff.eng.p0413`. The test company used the enabled flag and the SYSADM fixture's Designations import right.

Baseline commit `81ce71699e5b1084c3ef0352ff9605df1cb03ac5`. Implementation commits `8bf92855` and `0a169580`.

| Chromium viewport | Baseline | Updated |
| --- | --- | --- |
| Desktop 1280 × 800 | [Before](before-1280.png) | [After](after-1280.png) |
| Tablet 768 × 1024 | [Before](before-768.png) | [After](after-768.png) |
| Phone 360 × 740 | [Before](before-360.png) | [After](after-360.png) |

## Route behavior

The template catalogue shows version, columns and the user's last upload. Its available actions come from the template's import and export rights. Uploading creates a job and opens its preview at `/import/job`. The job page performs the separate commit. History shows the job ID, file, import type, status, row counts, starter and time.

The baseline hid file validation details and used a fresh idempotency key for each upload attempt. History downloaded a different set of rows when the user filtered by owner or text. The updated form retains the workbook and existing-record policy on recoverable failure. A new file, policy or template starts a new attempt. History and export share the same filter and sort logic. The server applies company and owner visibility, the existing export cap, masking and audit.

## Acceptance checks

- The SYSADM fixture opens the page through the role menu and direct link. EMP receives the permission screen and has no menu entry. Disabling the company flag gates both entry points. DIR approves the template change submitted by a different user.
- The untouched form disables submit. Uploading a text file identifies the file field. A valid workbook submitted again after a simulated lost success response produces exactly one job. The mixed workbook preview reports four errors, offers the error file and commits the two valid rows.
- The browser downloads the template, master data and CSV, XLSX and PDF histories. An interrupted export shows an error and permits retry. A text filter with no matches exports zero matching data rows. API checks compare everybody's jobs and the caller's own jobs and verify row access, formula neutralisation, approval and commit rollback.
- At all three sizes the route fits the viewport, its visible form and button controls measure at least 44 × 44 CSS pixels, and its scoped WCAG 2/2.1 A and AA axe scan reports zero violations. Selecting Upload from the catalogue moves focus to the file input.

The brief and the repository's part 04.13 discovery, completion record and Form floorplan supplied the reference. The separately named prompt contract, module contract and execution guide were unavailable. Visual approval is pending until the page owner reviews the captures against an approved device reference.

The production build, TypeScript, changed-file ESLint and Git patch checks passed. All 21 selected unit and API tests passed. Chromium passed 15 cases. The mobile project skipped one repeat of the scenario that already exercises desktop, tablet and phone.
