# P067 · My Exports

The account menu and the direct URL open `/account/exports` for a signed-in user when the company enables `ff.ui.p0303`. The server returns the user's latest 50 background export jobs in the current company, newest first. The route offers refresh and retrieval of a completed file. The originating report owns selection, filters, sorting, masking and file generation.

Baseline commit `60fcfaf5a5547f1104609bd8bed1c2e4235fe64a`. Implementation commit `5f83e23c8bf30259396057394963b84ab5d12191`. The W03 list floorplan and Part 03.03 implementation records served as references. The checkout lacked the standalone prompt contract and execution guide.

## Field-user walkthrough

The SE account owns five synthetic jobs, one in each state. A job belonging to another user is excluded. Phone cards label each field. The tablet and desktop tables preserve server order.

| Browser | Original | Updated |
| --- | --- | --- |
| 360 × 740 | [Original](original/mobile.png) | [Updated](updated/mobile.png) |
| 768 × 1024 | [Original](original/tablet.png) | [Updated](updated/tablet.png) |
| 1280 × 800 | [Original](original/desktop.png) | [Updated](updated/desktop.png) |

## Verification

- All 12 route tests passed across the three sizes. SE and PM fixtures exercised menu access, company and owner isolation, the 50-job bound, empty state, progress polling, zero written rows, expiry before purge, flag-off access, offline controls, keyboard download, server-error recovery, byte-for-byte CSV retrieval and one download audit entry.
- Two administrator sign-in tests passed. Desktop and phone users followed a bookmark through password and MFA and arrived back at My Exports.
- Production build, scoped ESLint, typecheck and UI v3 page audit passed.

- All 25 selected API, permission, device and design-system tests passed. The broader desktop and phone browser regressions passed 26 checks. The suite skips the duplicate mobile register and page-crawl cases.

## Visual review

Each image below shows the standard empty-account fixture in the SUPADM shell. The percentages are the share of pixels that differ from the previous reference using Playwright's comparator. The acceptance threshold is 1%. The page owner approved all nine on 2026-12-05. A fresh run passed each comparison against the adopted references.

| Theme | 360 × 740 | 768 × 1024 | 1280 × 800 |
| --- | --- | --- | --- |
| light | [4.13%](themes/account-exports-light-360.png) | [1.31%](themes/account-exports-light-768.png) | [1.69%](themes/account-exports-light-1280.png) |
| dark | [4.17%](themes/account-exports-dark-360.png) | [1.29%](themes/account-exports-dark-768.png) | [1.69%](themes/account-exports-dark-1280.png) |
| high-contrast | [4.97%](themes/account-exports-high-contrast-360.png) | [1.86%](themes/account-exports-high-contrast-768.png) | [2.32%](themes/account-exports-high-contrast-1280.png) |
