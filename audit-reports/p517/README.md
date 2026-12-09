# P517 Checklist Templates

Route `/qa/templates` under `ff.qa.p1801`. Baseline `0e86f81c022647670b86894bb0aa0eb1d5e5621e`. Implementation and browser checks `f9f7adda42fe096f91b06e29b2c9dac00b03a93a`.

QCMGR holds `qa.template.view` and opens the list through the quality menu and the direct route. QCE creates and edits drafts. SK can read and print. CFO lacks the list permission. Tests use isolated synthetic companies and the development identity shell.

## Acceptance checks

- QCMGR can return to the same row on page two of 26 drafts sorted by descending code. Search yields zero or one matching row. Editing the draft increases the concurrency counter while the Version column continues to show revision 1. The phone displays labeled cards and returns focus to Filters when the filter sheet closes. The open Views menu fits the viewport and its control is at least 44 px tall.
- A keyboard-opened record displays its section and question. An interrupted PDF download shows an inline retryable error. Retrying produces a PDF named for the selected template and revision, with exactly one successful print in the record audit history.
- SK sees the read-only list. Direct create and edit links show their required permissions. CFO sees the access-denied state and has no template menu entry. QCE cannot edit the approved original. Retrying an interrupted draft read loads its form. Saving a zero pass threshold retains the existing rule for a failing answer, the required flag and Hindi question text.
- The companion workflow exercises preview, template approval, ITP hold and witness points, and a signed inspection with a failing numeric result and photographic evidence. Sample chains, calibration, lot release and retests belong to other QA workflows. [W09 handoffs](../w09/README.md) · [Module rules](../../docs/erp/COMPLETION/18.01.md)
- The shared QA document bar now displays print progress and inline download errors. Its existing authorization, print endpoint and audit behavior apply to sibling document pages. The shared List Report accepts an optional response selector so Checklist Templates can display the business revision while the record API retains its concurrency data.

## Scope and follow-up

The List Report describes this list as ineligible for filtered export. A future spreadsheet export needs the QA owner's acceptance of its columns and formats, company and permission scope, filters, row counts, selection and export audit trail. The existing per-record PDF is covered above.

The supplied brief and checked-in CLS list floorplan, W09 report and QA module rules guided this change. The separately named prompt contract, module contract and execution guide were unavailable. Visual approval is pending a page-and-device reference from the QA owner.

## Verification

Production build, TypeScript, targeted ESLint, bundle budget, all nine QA service tests and all 19 List Report tests passed.

The repository-wide run started before P517 and finished with 2,245 passed, 17 skipped and four failures. Rerunning those four files on this branch passed 18 of 19 tests, including the rollback, design-literal and menu-cache checks. The zero-downtime deployment rehearsal still failed and observed nine connection resets over 3,060 requests. The outstanding deployment result is outside this page's scope.

All nine Chromium scenarios passed on the final build. Each viewport ran the exact-route P517 acceptance scenario, the inspection workflow and the QA dashboard. Screenshots capture the full document at the stated viewport.

| QCMGR viewport | P517 expected result | Result | Captures |
| --- | --- | --- | --- |
| Desktop 1280 × 800 | Table shows revision 1 after edit, restores page and search, downloads the selected PDF | Pass | [Before](before-1280.png) · [After](after-1280.png) |
| Tablet 768 × 1024 | Same table and workflow, with touch-sized view controls and no horizontal page overflow | Pass | [Before](before-768.png) · [After](after-768.png) |
| Phone 360 × 740 | Labeled record cards, keyboard-dismissable filter sheet, preserved page and search, PDF retry | Pass | [Before](before-360.png) · [After](after-360.png) |
