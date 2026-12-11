# P594–P599 · Contract and security registers

Baseline `86164ac7` · Implementation `ff3457e3` · Module contract W10 / M-CTR

Chromium was used with synthetic companies, separate users and an isolated SQLite database. Each fixture had two projects with client contracts, one approved through COMMGR, PD and DIR and one in draft. It also had three obligations (overdue, due in 5 days and due in 60 days) and a draft amendment. Three bank guarantees were set up: an approved performance guarantee against a ₹10 Cr State Bank of India limit, an advance guarantee and a received guarantee. There were two insurance policies, one approved. The acceptance role is the commercial manager (COMMGR). PM, ACCMGR and DIR covered the restricted and approver checks, and QA (QCE) covered the denied check.

| Route · flag | Acceptance outcome | Desktop 1280 × 800 | Tablet 768 × 1024 | Phone 360 × 740 |
|---|---|---|---|---|
| P594 `/ctr/contracts` · `ff.ctr.p2101` | Type (Item rate) and Completion (31-Mar-2028, or the revised date once an amendment is approved) now show. They were blank on the baseline. A search leaves one contract, and the CSV holds that one row under the existing 11-column header and `contracts-<date>.csv` name. Back from the record restores the search. PM sees the register without New contract or Export. | Pass · [before](baseline/desktop-contracts.png) · [after](result/desktop-contracts.png) | Pass · [before](baseline/tablet-contracts.png) · [after](result/tablet-contracts.png) | Pass · [before](baseline/mobile-contracts.png) · [after](result/mobile-contracts.png) |
| P595 `/ctr/obligations` · `ff.ctr.p2101` | Counts are 1 overdue, 1 due soon and 1 later. The Overdue tile filters to one row and writes `state=OVERDUE` to the address. Back from the contract and a reload keep the filter. An interrupted CSV keeps the filter and shows an inline error. Retry downloads `obligations.csv` with one row. PM can mark obligations done but is not offered the CSV, which needs `ctr.contract.export`. | Pass · [before](baseline/desktop-obligations.png) · [after](result/desktop-obligations.png) | Pass · [before](baseline/tablet-obligations.png) · [after](result/tablet-obligations.png) | Pass · [before](baseline/mobile-obligations.png) · [after](result/mobile-obligations.png) |
| P596 `/ctr/amendments` · `ff.ctr.p2101` | The CSV keeps its 8-column header and holds the draft amendment. A search with no match shows the no-match state. Back from the amendment restores the list. PM sees neither New amendment nor Export. | Pass · [before](baseline/desktop-amendments.png) · [after](result/desktop-amendments.png) | Pass · [before](baseline/tablet-amendments.png) · [after](result/tablet-amendments.png) | Pass · [before](baseline/mobile-amendments.png) · [after](result/mobile-amendments.png) |
| P597 `/ctr/bank-guarantees` · `ff.ctr.p2102` | Type, Bank and Expiry now show on desktop and on phone cards. They were blank on the baseline. Rows sort by expiry with the advance guarantee first. The phone filter sheet's Approved filter leaves one row, and Escape returns focus to the Filters button. Searching for "Axis" leaves one row and a one-row CSV, and Back keeps that search. PM sees neither New nor Export. | Pass · [before](baseline/desktop-bank-guarantees.png) · [after](result/desktop-bank-guarantees.png) | Pass · [before](baseline/tablet-bank-guarantees.png) · [after](result/tablet-bank-guarantees.png) | Pass · [before](baseline/mobile-bank-guarantees.png) · [after](result/mobile-bank-guarantees.png) |
| P598 `/ctr/insurances` · `ff.ctr.p2102` | Type now shows (Workmen compensation). A policy-number search exports one row under the 10-column header. PM sees neither New policy nor Export. | Pass · [before](baseline/desktop-insurances.png) · [after](result/desktop-insurances.png) | Pass · [before](baseline/tablet-insurances.png) · [after](result/tablet-insurances.png) | Pass · [before](baseline/mobile-insurances.png) · [after](result/mobile-insurances.png) |
| P599 `/ctr/securities` · `ff.ctr.p2102` | The tiles show ₹ 2.50 Cr given and ₹ 50.00 Cr insured, where the baseline wrapped "50,00,00,00 0". The bank column is now "Margin held" (₹ 25,00,000), not "Margin %". A 30-day period drops the policy due in 40 days and survives a reload. COMMGR and DIR see the limits without the form or Remove; the server refuses both for them. ACCMGR submitting an untouched form gets the error summary with focus on Bank. A −5 limit is refused on its field and keeps "Canara Bank". A ₹5 Cr limit saves. | Pass · [before](baseline/desktop-securities.png) · [after](result/desktop-securities.png) | Pass · [before](baseline/tablet-securities.png) · [after](result/tablet-securities.png) | Pass · [before](baseline/mobile-securities.png) · [after](result/mobile-securities.png) |

**Visual approval pending.** No approved page-and-device pair was recorded for these routes. The results follow the repository's list report and form defaults.

## Defects fixed

1. **Blank register columns.** `ctr.contracts`, `ctr.bank_guarantees` and `ctr.insurances` declared the columns `type`, `completion`, `bank` and `expiry`, but their rows had no such keys. Those cells, the phone cards and the list-route exports were empty, and the default Expiry sort column on the guarantee register was blank.
2. **Exports out of scope.** The CSV of all four registers ignored the search, filters and sort, and stopped at the first 100 rows. The XLSX and PDF buttons fetched that same CSV. The list-route source exported regardless of the route flag. The fix narrows exports to rows inside both the view grant and the export grant, as the RMC registers do. CSV headers, filenames and the audit entry (`N row(s)`) are unchanged.
3. **Actions the server refuses.** New, Export, the obligations CSV, and the bank-limit form and Remove were offered to people without the permission, and the click failed. PM saw New contract, and COMMGR saw a limit form that answered 403. They are now shown only to holders of the matching permission. No grant was added or removed.
4. **Recoverable errors.** A failed obligations download raised a browser alert. It now shows progress and an inline retry. On the forms of these routes, field errors from the server never reached their fields because the form passed a string where `Field` reads the error object. They now do.

## Checks

| Check | Result |
|---|---|
| API · `tests/ctr-registers.test.js` (new) | 2 of 2 pass. A 103-guarantee register exports 103 rows. A reader who can view projects A and B but export only A exports 102 rows. Filters, search, unknown parameters (400), PM (403) and both flags (404 on CSV and list route) are covered. |
| API · all `tests/ctr-*.test.js`, i18n parity, list, export and RMC register suites | 42 tests and 19 tests, all pass |
| Browser · `e2e/ctr-route-access.spec.js` (new) | 18 of 18 pass: six routes at three sizes. Each covers QCE refused by direct link and menu, COMMGR menu entry and direct link, recovery after an aborted read, no sideways scroll, 44 px targets, axe (WCAG 2.1 AA) on the route, and flag off hiding the page and menu entry. |
| Browser · `e2e/ctr-registers.spec.js` (new) | 12 of 12 pass: the outcomes in the table, at three sizes |
| Browser · `e2e/ctr-contracts.spec.js`, `ctr-securities.spec.js`, `ctr-claims.spec.js` | 9 of 9 pass at three sizes |
| Build, typecheck, scoped ESLint, route declaration (5,330 routes) | Pass |

To repeat, run `npm run build` and then `npx playwright test -c playwright.ctr.config.js`. Set `PW_EXE` to use an installed Chromium. The server suites run with `node --test tests/ctr-*.test.js`. Node 24 is required.

## Notes for the module owner

- **Pending item.** The standalone prompt contract, M-CTR module contract, execution guide and an approved CLS visual reference were not in the checkout or attachments. Scope follows the six route briefs, the list report and form floorplans in the repository, and the RMC register handovers P584–P592.
- **Capability not built.** `/securities/exposure` already accepts `projectId`, but the page does not offer it. A project filter on P599 would be new capability. Its acceptance plan is below; it is not built.
- **Workflow and billing unchanged.** No approval, workflow, rate, schedule, notice history or change-to-BOQ data was changed. The approval chains in the fixture ran unmodified.
- **Next dependency (closed).** The five other CTR registers now export through the same filtered source. See the follow-up section. The next pages are P600–P609, each with its own brief.

## Follow-up · the five other CTR register exports

Work orders (`ff.ctr.p2103`), subcontractor compliance (`ff.ctr.p2104`), variations (`ff.ctr.p2105`), claims (`ff.ctr.p2106`) and escalations (`ff.ctr.p2107`) changed in four ways.

1. **Export source.** These registers exported the first 100 rows of the list route. The platform refuses that path past 100 rows. Each register now has an `exportSource`, so the list-route CSV, XLSX and PDF, and the `/<register>/export` CSV, carry every row of the current filters, search and sort.
2. **Scope.** The rows exported are the view scope ANDed with the export grant.
3. **Flags.** The router's flag messages are reused, so a register whose flag is off answers 404 on every export path.
4. **New registration.** Subcontractor compliance had no list-route export. It is now registered.

Three registers had columns that rendered blank because the row map left out their keys:

| Register | Missing keys |
|---|---|
| Work orders | `type` |
| Variations | `source` |
| Claims | `type`, `timeBar` |

All five pages now keep their list state in the address, so Back preserves it, and they show Export only to holders of the export grant. Disputes is unchanged: its list route has no export source, so Export stays hidden. That is the existing behaviour.

| Check | Result |
|---|---|
| API · `tests/ctr-registers.test.js` (now 4 tests) | 4 of 4 pass. 101 work orders export 101 rows on both paths. A search that matches nothing exports 0 rows. Every list column has a key. An unknown filter returns 400, the project manager (view only) gets 403, and each flag off returns 404. |
| API · all `tests/ctr-*.test.js` | 36 of 36 pass |
| Browser · `e2e/ctr-registers.spec.js` (new P2103–P2107 test) | 3 of 3 pass at desktop, tablet and phone. For COMMGR, Export is shown, the search follows the address, the export menu reports the filtered count (0 rows, CSV disabled) and there is no sideways scroll. For the project manager, Export is absent. |
| Browser · full `playwright.ctr.config.js` | 39 of 39 pass, before the new test was added |
| Build, typecheck, scoped ESLint, route declaration (5,330 routes) | Pass |

## Acceptance plan · project filter on P599 (not built)

**Why it is not built.** The page has no project filter today. Adding one is new capability under the brief, so this section is the plan only.

**Open decision for the module owner: what the bank table means under a project filter.** `exposure()` applies `projectId` to the guarantees, so each bank's *used* amount becomes that project's share. The *limit*, however, is company-wide. Headroom and utilisation would then look larger than they are, and the over-limit alert could fail to fire. Choose one:

- **(a) Recommended.** Filter the KPIs and the expiring lists by project, but keep the bank table at company level, labelled as such.
- **(b)** Under a project filter, show project used against the company limit, with headroom hidden.

**The same effect already happens today.** A person who can see only some projects gets *used* figures limited to their projects, because the query applies `scopeOf`. The owner may want to decide this case at the same time.

**Acceptance criteria**

1. **Choices.** The project picker lists only projects where the person holds `ctr.bank_guarantee.view`. The default is All.
2. **Address.** The choice is written to the address as `projectId`. Back and reload keep it, and so does a shared link, within the receiver's scope.
3. **Unauthorised project.** A `projectId` outside the person's scope gives the empty or no-permission state, not other projects' figures. The API test asserts 403 or empty, as the owner decides.
4. **What changes.** The KPIs (given, received, margin, expiring, policies) and both expiring lists match the chosen project. The bank table follows decision (a) or (b).
5. **Layout.** On phones the picker sits in the filter sheet. Targets are at least 44 px, there is no sideways scroll, and axe reports no issues.
6. **Unchanged.** Flag `ff.ctr.p2102` and the roles (COMMGR plus an authorised approver for acceptance) stay as they are. Bank-limit management stays with CFO and ACCMGR.
7. **Tests.**
   - API: a two-project fixture, checking totals per project and the out-of-scope project.
   - Browser: desktop, tablet and phone, covering the filter, Back, the address, and phone sheet screenshots for visual approval.
