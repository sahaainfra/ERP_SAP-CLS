# P676–P680 Period close, financial statements, finance dashboard, year end and inter-company

Five routes, one reviewed diff:
- **Period close, statements, dashboard and year end** share `ClosePages.jsx` (part 23.14, flag `ff.fin.p2314`).
- **Inter-company transactions** are in `InterCompanyPages.jsx` (part 23.15, flag `ff.fin.p2315`). Its other pages (the inter-company reconciliation, the consolidated statements and the JV partner statement) did not change.

All five reuse:
- the finance form helpers from P638: `FormErrors`, `check`, `keepInAddress`;
- the on-page question and download helpers from P641: `AskPanel`, `DownloadButton`, `useDownload`;
- the shared page parts from P666 (`pageParts.jsx`): keyboard tabs, month and date checks, a value kept in the address, the decision panel, the missing-record state.

The baseline is `a3b5fa46`, main after the P661–P675 merge (PR #153). The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/cl-fixture.js` (`clWorld`). It holds a group of two companies; the parent keeps Tower A's books:
- **2025-26:** ₹1 crore of capital, and ₹40 lakh billed and ₹25 lakh of cost on Tower A, collected and paid within the year. The CFO closed every module of each of its twelve months in the period control; its balances are not yet carried forward.
- **2026-27:** ₹50 lakh more capital. In each of the last two months, Tower A's billing (₹50 lakh, then ₹30 lakh) and its cost (₹20 lakh, then ₹12 lakh).
- **The close of the month before last:** the checklist done with evidence and the other modules locked. The accounts manager sent it and the CFO approved it. A reopen asked for by the accounts manager waits for the CFO.
- **The close of last month, in progress:**
  - the depreciation done;
  - the bank reconciliation done by the accounts executive;
  - the payroll started;
  - the rest open.
- **The subsidiary:** its own accounts manager and a cost centre. The parent's CFO keeps it as a 100 % subsidiary. There are three charges of the parent to it:
  - ₹1,25,000, posted (approved by a second accounts manager and accepted by the subsidiary);
  - ₹80,000, waiting for the subsidiary;
  - ₹45,000, a draft.
- **A finance maker** who holds both the accounts manager's and the accounts executive's roles, for the closing entries of the year (see the findings).

Everything the people do goes through the API as the people who may do it. The journals of the books, the users and the cost centre are rows put in the database. Both flags are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/finance/close` | P676 | `fin.period.view` · `ff.fin.p2314` | Form | ACCMGR, CFO, FINEX, AUD, SE (denied) | Pass |
| `/finance/statements` | P677 | `fin.statements.view` · `ff.fin.p2314` | Form | ACCMGR, CFO, DIR, AUD, FINEX (denied) | Pass |
| `/finance/dashboard` | P678 | `fin.dashboard.view` · `ff.fin.p2314` | Overview page | CFO, ACCMGR, DIR, AUD, FINEX (denied) | Pass |
| `/finance/year-end` | P679 | `fin.period.view` · `ff.fin.p2314` | Form | CFO, ACCMGR, ACCMGR + FINEX maker, FINEX, AUD, SE (denied) | Pass |
| `/finance/inter-company` | P680 | `fin.transaction.view` · `ff.fin.p2315` | Form | ACCMGR, CFO, DIR, AUD, subsidiary ACCMGR, FINEX and SE (denied) | Pass |

The acceptance roles were CFO, ACCMGR and an authorised finance maker:
- **FINEX (the finance maker)** completes its own close tasks. It holds no statements, dashboard or inter-company grant, so it was checked as refused there.
- **The ACCMGR + FINEX maker** made the year's closing entries, which no single default role can make.
- **DIR** reads without Export; **AUD** reads and exports; **SE** holds none of the grants.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- the close in progress, a task's evidence form, the closed month, the reopen and a missing close;
- the four statements;
- this year and the previous year at the year end;
- the new transaction form, the relationships and the received list;
- a draft, a posted transaction, one to accept (as the subsidiary) and a missing one.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 163 → 4 (see below) | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 147 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 143 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

**The four desktop controls left.** They are the shell's breadcrumb Home link and Add to favourites button, twice each, on the missing close and the missing transaction. They are page chrome outside the route: when a record is missing there is no route section to scope to, so the probe measures the whole `main` area. Before the change those two pages showed No permission and were counted as refusals, so their chrome was not measured. The same four were recorded in P666–P675.

**Before the change**, these controls were under 44 px, at every size:
- the header links, back links and record links (18–20 px);
- the dashboard's exception links, View all and the chart's Show as table, CSV and PNG buttons (28 px);
- the statement lines and trial balance rows (36 px).

The probe's record of each role, route and size is in `result/probe-<device>.json`.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- **A missing record said "No permission".** A missing close, reopen request, financial year or inter-company transaction (404) now says the record does not exist and links back. The year end offers the current year.
- **Actions offered without their grant**, which the server then refused:
  - Start a close, to the CFO and the auditor (no `fin.period.create`);
  - New inter-company transaction and Export, to the director (no `fin.transaction.create` or `fin.transaction.export`);
  - Export of the statements, to the director (no `fin.statements.export`);
  - Add a relationship, to everyone (needs `fin.ic.configure`);
  - Print of a close and of a transaction, to everyone (needs `fin.period.print` or `fin.transaction.print`).
- **Links to pages a role cannot open:**
  - the consolidation link (needs `fin.consolidation.view`);
  - the close's link to the statements (needs `fin.statements.view`);
  - the dashboard tiles' drill-downs (treasury, statements, receivables), each now a link only with its view grant;
  - the year end's journal link (needs `fin.journal.view`).
- **An empty list** says who starts a close or raises a transaction to a role that cannot.

**Questions asked on the page.** Five actions used `prompt()` and dropped a short reason without a word:
- reopening a task (5 characters);
- asking to reopen a month (10);
- closing the year (5);
- disputing a charge (5);
- dropping or reversing a transaction (5).

They now open the on-page panel from P641: its heading takes the focus, the reason is checked at its field, the server's answer (for example, a second reopen while one waits) is said in the panel, and Cancel gives the focus back. Deleting a draft transaction, which happened at once, is now confirmed the same way. Print and Export used `alert()` on failure; they now say they are preparing the file and show a failure on the page.

**Forms** (the Form floorplan). Each now checks what the server checks before sending. Its error summary takes the focus and links to each field; what was typed stays; server messages are shown at their fields.
- **Start a close:** a month that has ended (the field allows no later one). A month already in progress or closed is the server's 409, shown in the same summary.
- **A task's evidence:** as long as its check asks:
  - none when the check passes;
  - 10 characters when it fails;
  - 5 when checked by hand or not applicable.

  The field says how many. The form's heading takes the focus and Not now gives it back to Mark done.
- **Add a task:** a name of 3 characters.
- **New inter-company transaction:** the group company (chosen when there is only one), a date, an amount in rupees above nil, the account and a description of 3 characters. Before, nothing was checked and the server's message replaced the page's error.
  - When no group company is related, the form says so instead of an empty list.
  - The form's heading takes the focus, and Not now gives it back to New.
- **Acceptance:** the account is said at its field; the cost centre says it is optional.
- **Relationship:** the company's number and a holding from 0 to 100 %, said at their fields.
- **Units:** the amount says rupees with an example, and the holding its range.

**State in the address.**
- **Statements:** the month, the period (month, quarter, year to date, year) and the statement tab. Before, only the month was kept and a reload went back to the balance sheet.
- **Dashboard:** the month.
- **Year end:** the year.
- **Inter-company:** the tab and the direction. The list keeps its rows while another direction loads, so the tab keeps the focus.
- Defaults are left out of the address, and every value survives a reload. A month after this one is said at its field and the last good month stays shown.
- A month of no financial year (422) says so on the statements and the dashboard, instead of the generic error.

**Overview** (P678, the dashboard).
- **Unchanged:** the KPI definitions, units and server figures.
- **The date:** the as-of date and the financial year are said first.
- **Decision figures first:** cash, revenue for the year to date, gross margin % and EBITDA for the year to date come before the month and the exceptions. Working capital, DSO and DPO, and margins and debt follow, each group named.
- **The exact values:** every figure has its exact value in a table (Exact values). The tiles shorten amounts of a lakh and more.
- **The revenue drill-down:** the year-to-date revenue tile opened the month's statements, so its total could not match. It now opens the year-to-date profit and loss of the same month, with the same total.
- **No data:** a year with nothing posted up to the month says so instead of a page of ₹ 0.00.
- **Changing the month** keeps the last figures shown while the next ones load, so an opened table stays open.

**The close board.**
- On a phone the checklist is one column at a time, with tabs that follow the arrow keys. On a tablet and desktop it is three columns.
- Each task's check is said in words for a screen reader, as well as by its mark.
- A figure below nil is red and bold, and named in words.
- The statement lines are full-width buttons that say whether they are open and which list they open.

**Layout.**
- Every control on the five routes is a 44 px target.
- On a phone the action bars of the close, the statements, the year end and a transaction are not pinned, so they do not sit over the fields above the keyboard.
- The cards, board and lines use classes in `masters.css` instead of inline pixel styles:
  - `ClosePages.jsx` goes from 22 literal lengths to 0;
  - `InterCompanyPages.jsx` from 12 to 7 (the seven are in the unchanged sibling pages).

No close rule, check, lock, approval band, statement line, KPI formula, carry-forward, inter-company rule, posting or segregation-of-duties rule changed. No server code changed.

## Findings for the module owner (not changed here)

1. **No default role can make the year's closing entries.** The year end offers "Make the closing entries" only to someone with both `fin.period.edit` and `fin.journal.create`. The accounts manager has the first, the accounts executive the second, and the CFO neither. The spec uses a person who holds both roles. Granting either is a role decision with its own acceptance plan.
2. **Closing entries fail when a balance needs a project.** The carry-forward groups the balances by account and branch, not by project. A receivable or payable balance on an account that requires a project (for example `140001 Trade receivables - clients`) is refused with "A posting to 140001 … needs a project". The page shows the server's message. The fixture settles the year's receivable and payable so the flow can be tested.
3. **Not offered on the page.** The server has an export of the periods (`/periods/export`, `fin.period.export`) and the withdrawal of a reopen request, but the pages offer neither. Each is a new capability for a separate acceptance plan.
4. **Role-scoped drill-downs.** Every default role with `fin.dashboard.view` also holds the treasury, statements and receivables grants. The gating of the drill-downs is in place but cannot be seen with the default roles.

## Checks run

| Check | Result |
|---|---|
| `e2e/cl-p676.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p676-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `cl-p2314` and `ic-p2315` specs (desktop and phone) | 4 pass, 0 fail |
| `cl-p2314`, `ic-p2315`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests; i18n coverage check | Pass |
| `npm run build`, `tsc --noEmit`, scoped ESLint | Pass |
| `npm run erp:regression -- --skip-e2e --skip unit-api,coverage-gate` | All 25 stages pass (unit-api and coverage run in the CI unit shards) |

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js cl-p676 --trace off
P676_OUT=audit-reports/p676-p680/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p676-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** The dashboard brief names the FIN-D, FIN-M and FIN-C variants, but no approved reference exists in the repository. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - `masters.css` gains the board, task, lock, evidence, statement-line and inter-company row classes, scoped to these pages' classes.
  - The English and Hindi catalogues gain the `px.*` (close) and `ix.*` (inter-company) texts. Hindi keeps CFO in Latin letters, as its other close texts do.
  - The E2E isolation audit counts `clWorld` as a world with its own company.
  - `docs/erp/UI_V3_PAGE_AUDIT.md` is regenerated. It now labels `/finance/inter-company` a Report instead of a Form. Its classifier follows a page's components one level deep, and the new transaction, the acceptance and the relationship forms are now components of their own, two levels down. The page follows the Form floorplan of the brief. Following two levels would also relabel two unrelated pages, so the classifier was not changed.
- **Not changed:** no new capability was added (see the findings).
- **Next dependency:** P681 onward.
