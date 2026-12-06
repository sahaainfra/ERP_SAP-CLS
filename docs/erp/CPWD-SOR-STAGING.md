# Stage CPWD schedule items for draft Excel import

Use the original text-layer PDF and the code of an existing draft CPWD schedule. Run from the repository root.

```sh
node scripts/cpwd_sor.mjs stage schedule.pdf DSR-DL "Delhi DSR 2026" review.json
```

The review file contains the source filename, SHA-256 fingerprint, edition label and every extracted text line in physical page order. Item codes, descriptions, units and rates are suggestions. Compare them with the printed schedule, particularly headings, wrapped descriptions, footnotes and columns that share a line. Image-only pages require a verified text-layer PDF.

For each line, set `decision` to `include` or `exclude`. For an included item, correct its fields and supply the parent item code where applicable. For an excluded line, enter a reason. For a continued description, copy its text into the item and identify that item in the continuation line’s exclusion reason. Keep the original page, line number and source text intact. Preserve the review file with the PDF.

```sh
node scripts/cpwd_sor.mjs workbook schedule.pdf review.json draft.xlsx
```

The workbook records the PDF fingerprint, edition label, Data row to source-page mapping, and counts of included and excluded lines in Instructions. Generation checks that all original lines are accounted for and each included item code is unique. The commands create new output files.

In the Excel import service, choose **Schedule of rates items (DSR / SOR)**. Check that the company and current draft edition for the book code match the review, then validate the workbook and inspect the preview. The importer resolves the draft by book code. It can replace existing items with matching codes. Commit only the reviewed changes. Edition activation remains a separate operation. The import requires both Excel import and rate-edit permissions.
