# P683–P684 JV partner statement and item category mapping

Two routes, one reviewed diff:
- **The JV partner statement** is the last page of `InterCompanyPages.jsx` (part 23.15, flag `ff.fin.p2315`). The file's other pages (P680–P682) did not change.
- **The item category mapping** is `CategoryMappingPage.jsx` (part 06.05, flag `ff.mdm.p0605`).

Both reuse:
- the finance form helpers from P638: `FormErrors`, `check`;
- the runner from P641 (`useGlRunner`);
- the shared page parts from P666 (`pageParts.jsx`): the date check, a value kept in the address (`useKept`), the financial year's start, the grant check, the missing-record state;
- the 44 px layout of `masters.css` (`fin-masters`). One class was added: the indent of a child category.

The baseline is `73b76947`, main after the P681–P682 merge (PR #155). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/jvm-fixture.js` (`jvmWorld`), one company with the 2026-27 financial year:
- **Tower A, run as a joint venture:** last month ₹50 lakh billed and ₹20 lakh of cost on it. The accounts manager keeps a partner, Larsen Infra, with 26 %, so the company's own share is 74 %.
- **Tower B:** nothing posted and no partner.
- **The item categories of a new company,** every one mapped, and three more:
  - Paint, under Civil, with no mapping of its own (it uses Civil's);
  - Hired transport, with no mapping at all, so the mapping is incomplete;
  - Tools, with a change of its mapping waiting for the CFO.

The journals, the users, the second project and the categories are rows put in the database; the partner and the waiting change go through the API. Both flags are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/jv` | P683 | `fin.jv.view` · `ff.fin.p2315` | Form | ACCMGR, CFO, DIR, AUD, FINEX and SE (denied) | Pass |
| `/finance/category-mapping` | P684 | `fin.coa.view` · `ff.mdm.p0605` | Form | ACCMGR, CFO, PM, DIR, FINEX, SE (denied) | Pass |

The acceptance roles were CFO, ACCMGR and an authorised finance maker:
- **ACCMGR is the finance maker here.** It adds JV partners (`fin.jv.manage`) and proposes mapping changes (`fin.coa.edit`).
- **CFO** adds partners and approves mapping changes. It cannot propose them (no `fin.coa.edit`), so the page is read-only for it.
- **DIR and AUD** read the JV statement; **PM, DIR and FINEX** read the mapping; **SE** holds neither grant. FINEX and SE were checked as refused from the menu and the direct link.

The brief's "Check menu and direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`): the JV statement for ACCMGR, CFO, DIR and AUD; the mapping for every role but SE.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the two routes they include:
- the statement before a project is chosen and a project with nothing posted;
- the mapping with a changed row, and its error summary.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 14 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 14 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 14 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

**Before the change**, the mapping page's links to the item categories and to the changes waiting for approval were 15 px tall, on every role's page. The JV statement's controls already had 44 px inline styles.

The probe's record of each role, route and size is in `result/probe-<device>.json`.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- **Add a partner and its Save were offered to the director and the auditor** (no `fin.jv.manage`); the server refused. The form is now offered only to who may keep the shares.
- **The mapping's read-only roles** were shown the table with no word on who changes it. They are now told that the accounts manager proposes and the CFO approves.

**Forms** (the Form floorplan).
- **Add a partner** (P683). Before, Save stayed disabled until a name and a number were typed, and the server's answers replaced nothing on the page. Now:
  - the name (2 characters) and the share (above 0 and below 100 %, at most 4 decimals) are checked before sending;
  - the error summary takes the focus and links to each field;
  - the server's answers are shown: "the partners' shares would reach …" (400) at the share, and "That partner already has a share in the project." (409) in the summary;
  - what was typed stays; after a save the form empties and the shares are recalculated;
  - the share says what the company keeps now and that the partners together stay below 100 %.
- **The statement's range** (P683). The project, the start and the end are kept in the address. Each date is checked, and an end before the start is said at its field while the last figures stay. The start defaulted to 1 April of the calendar year, which in January to March is a date after today; it now defaults to the first day of the financial year.
- **Sending mapping changes** (P684). Before, nothing was checked: the server's messages were named by the row's place in what was sent ("rows.0.expenseAccountId") and never reached their row, and the summary did not take the focus. Now:
  - a consumption account for every changed row, a date when one is given and a reason of 10 characters are checked before sending;
  - the summary takes the focus and links to each field, named with its category ("Consumption account of Hired transport");
  - the server's answers go to the field of their row;
  - what was chosen stays.
- **A category sent meanwhile by someone else** (409, "already waiting for approval") is said in the summary. The list is read again, that row shows its change waiting, and its edit is dropped, so the rest can be sent.
- **Unsent changes** are counted ("2 category(ies) changed and not sent yet"). Untouched, there is nothing to send. Send says it is working, and Discard clears the changes.
- **Units and help:** the date says the earlier mapping holds until the day before; the reason says the CFO reads it.

**The statement** (P683).
- A scope line says the project and the range, announced as the figures change.
- The statement lines (revenue from operations, cost of materials, …) that the server already returned are now shown.
- A range with nothing posted says so instead of a page of ₹ 0.00.
- A project that does not exist (404) says so with a way back, instead of No permission.
- A result below nil is red and bold, and named in words for a screen reader.
- The lead partner is named.

**Text.** The mapping page's status line, row status, select names, card labels, send button and messages were English text in the code; they are now in the English and Hindi catalogues.

**Layout.**
- Every control on the two routes is a 44 px target.
- On a phone neither form is pinned, so neither sits over the keyboard.
- The cards and lines use classes instead of inline styles: `InterCompanyPages.jsx` goes from 3 literal lengths to 0, and the mapping's child indent is a token.

No share rule, statement figure, mapping rule, maker-checker step, posting or segregation-of-duties rule changed. No server code changed.

## The test catalogue's scanner test (fixed here)

`tests/tst-catalogue.test.js` ("the scanner reads names, parts, requirement references and types") was red on main and on #153, #154 and #155 (unit shard 3). It requires nine in ten tests to belong to a part and six in ten to name the requirements they prove. Main had 89.55 % and 59.40 %.
- **Parts.** Nine E2E files of briefs P638–P660 had no `// Part` header, so their 27 tests belonged to no part. They now carry their parts, taken from their briefs' flags and reports:
  - P638–P640: 06.05;
  - P641–P645: 23.01;
  - P646–P650: 23.02–23.03;
  - P651–P655: 23.03–23.04;
  - P656–P660: 23.05–23.06.
- **Requirements.** The brief specs name no requirement. The UI v3 standard's phone rule M-01 (nothing scrolls the page sideways at 360 px) is a documented requirement scheme. The 19 brief tests that already check it with `noOverflow` now name it (M-01). The ten tests of `gst-p661` and `gl-p641` now check it too (the probes had measured no overflow on those routes), and name it.
- **Result:** 90.30 % and 60.15 %, and the test passes. The two specs were run again at the three sizes: 30 pass.

## Findings for the module owner (not changed here)

1. **Shares are added, never changed or removed, on the page.** The server can change a partner's share (`POST /jv-shares` with an `id`) and remove a partner with a reason (`DELETE /jv-shares/:id`), and it takes the partner's role (lead or member). The page offers none of these. Each is a new capability with its own acceptance plan.
2. **The server's default start.** Without a start, `/jv-statement` uses 1 April of the end date's calendar year, which in January to March is after the end. The page always sends both dates, so it is not affected.
3. **The CFO cannot propose a mapping change.** Only `fin.coa.edit` (the accounts manager) proposes; the CFO approves. This is the maker-checker as designed, recorded so the acceptance plan names the right maker.
4. **Any effective date is taken.** A mapping change accepts a date in the past as well as the future. Whether a past date should be refused is a rule for the module owner.

## Checks run

| Check | Result |
|---|---|
| `e2e/jvm-p683.spec.js`, desktop, tablet and phone | 6 pass, 0 fail |
| `e2e/p683-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `fin.spec.js` mapping test (desktop and phone) | 2 pass, 0 fail |
| `gst-p661` and `gl-p641` with the added overflow checks, desktop, tablet and phone | 30 pass, 0 fail |
| `ic-p2315`, `tst-catalogue`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests; i18n coverage check | Pass |
| Full unit suite (`tests/*.test.js`) | Running when this report was committed; result in the PR |
| `npm run build`, scoped ESLint | Pass |
| `npm run erp:regression -- --skip-e2e --skip unit-api,coverage-gate` | Running when this report was committed; result in the PR |

The spec covers, at each size:
- **Valid submit:** a partner added; a mapping change sent and approved by the CFO, after which the mapping is complete.
- **Untouched draft:** no project chosen; no mapping change, nothing to send; a change discarded.
- **Negative validation:** an end before the start; an empty partner form; a changed row without a consumption account and no reason.
- **Conflict and duplicate:** the partners reaching 100 % (400), a partner that already has a share (409), a category sent meanwhile by someone else (409).
- **Restricted roles:** DIR and AUD offered no partner form and the server refuses DIR's partner (403); CFO and PM read the mapping only and the server refuses PM's change (403); FINEX refused the JV statement and SE the mapping, from the menu and the direct link.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js jvm-p683 --trace off
P683_OUT=audit-reports/p683-p684/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p683-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for either route. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi catalogues gain the `jy.*` texts of the area `ic` and the `cmx.*` texts of the area `fin`. The old mapping texts that built the send button from pieces stay unused in the catalogue.
  - `masters.css` gains the child-category indent.
  - The E2E isolation audit counts `jvmWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
  - Nine earlier E2E files gain their part headers, and 29 earlier brief tests name M-01 (see above).
  - The P681–P682 report gets its full unit and static gate results.
- **Not changed:** no new capability was added (see the findings).
- **Next dependency:** P685 onward.
