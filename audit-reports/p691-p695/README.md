# P691–P695 Labour wages, contractor wage verification, statutory calendar and registers

Five routes, one reviewed diff:
- **P691–P693** are the three pages of `WagePages.jsx` (part 24.03, flag `ff.pay.p2403`): the wage run, the wage register and muster roll, and contractor wage verification.
- **P694–P695** are the two pages of `StatPages.jsx` (part 24.04, flag `ff.pay.p2404`): the statutory calendar with its files, BOCW cess and rules, and the labour registers with Form 16, bonus and gratuity.

All five reuse the parts of P685–P690:
- the finance form helpers (`FormErrors`, `check`), the runner and the on-page question (`useGlRunner`, `AskPanel`);
- the shared page parts: keyboard tabs, the decision panel, a value kept in the address (`useKept`), the rows of a record, the missing-record state;
- `payParts.jsx` (the role's grants, a file made on the server, the missing-record guard, the folding of nested server field names);
- the 44 px layout of `masters.css` (`fin-masters`), which gains a few payroll classes (a chip, a picked card, a check box target).

The baseline is `2c719f4c`, the P685–P690 commit on this branch. The implementation is the commit that adds this report.

All captures use the synthetic world in `e2e/wage-fixture.js` (`wageWorld`), one company with a Telangana project and its site:
- minimum wages for skilled and unskilled work and the departmental gang's contract rate for masons;
- **the departmental gang** (a mason and a helper) punching Monday to Wednesday of the last three weeks:
  - the week three weeks back is sent by the site engineer, approved by the site accountant, the project manager and the HR manager, and the mason paid in cash;
  - the week two weeks back is in draft;
  - last week has no run (the page's default);
- **three wage checks** of last month:
  - Shree Labour's sheet leaves a worker out and pays the other short (blocking variances), sent for verification;
  - Ganga Labour's sheet matches the attendance, sent for verification;
  - the gang's check is being compiled;
- **last month's payroll** approved and locked (two employees with PF, ESI and Telangana PT), its ECR prepared and the file generated.

The users, workers, punches, rates and the locked payroll are rows put in the database; the rest goes through the API. Both flags are on, as in the catalogue.

| Route | Brief | Permission · flag | Floorplan | Roles checked | Outcome |
|---|---|---|---|---|---|
| `/payroll/wage-runs` | P691 | `pay.wage_run.view` · `ff.pay.p2403` | Form | PAY, SE, SACC, PM, HRMGR, DIR, AUD; SUBCO, CFO, ACCMGR, EMP (denied) | Pass |
| `/payroll/wage-register` | P692 | `pay.wage_run.view` · `ff.pay.p2403` | Form | PAY, SE, SACC, PM, HRMGR, DIR, AUD; SUBCO, CFO, ACCMGR, EMP (denied) | Pass |
| `/payroll/contractor-wages` | P693 | `pay.wage_check.view` · `ff.pay.p2403` | Form | PAY, SACC, PM, HRMGR, SUBCO, DIR, AUD; SE, CFO, ACCMGR, EMP (denied) | Pass |
| `/payroll/compliance` | P694 | `pay.stat.calendar.view` · `ff.pay.p2404` | Form | PAY, HRMGR, CFO, ACCMGR, DIR, AUD; SE, SACC, PM, SUBCO, EMP (denied) | Pass |
| `/payroll/registers` | P695 | `pay.stat.register.view` · `ff.pay.p2404` | Form | PAY, HRMGR, CFO, ACCMGR, DIR, AUD; SE, SACC, PM, SUBCO, EMP (denied) | Pass |

The acceptance roles were the payroll officer and employee self-service:
- **PAY (payroll officer)** holds all five grants. It is the maker of wage runs, wage checks, statutory filings, files, registers and the BOCW cost.
- **EMP (employee self-service)** holds none of the five grants. It was checked as refused from the menu and the direct link on all five.

The other roles were checked as well:
- **makers on site:** the site engineer prepares wage runs and takes acknowledgements; the site accountant pays; the subcontractor coordinator compiles contractor sheets;
- **approvers:** the project manager and the HR manager approve wage runs, and the HR manager verifies sheets; the accounts manager and the CFO approve statutory payments, and the CFO configures the rules;
- **readers:** the director and the auditor read.

The brief's "Check menu and direct link" is recorded for each role in the probe (`menu` in `probe-<device>.json`), for every role of the table.

Screenshots for each route and device are in [`baseline/`](baseline) (original code) and [`result/`](result), named `<device>-<route>.png`. Besides the five routes they include:
- a new run sent empty, a run, a worker's wages open, the payment step, a run that does not exist;
- a register with a first day after the last;
- a check with variances, a check being compiled, a check that does not exist;
- the files, BOCW and rules tabs, a year that is not one;
- the Form 16, bonus and gratuity tabs.

| Chromium viewport | Controls under 44 px (before → after) | Scoped axe violations | Page overflow | Console errors |
|---|---|---|---|---|
| Desktop 1280 × 800 | 61 → 0 (4)* | 0 → 0 | 0 → 0 | 0 → 0 |
| Tablet 768 × 1024 | 57 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Phone 360 × 740 | 57 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

\* The counts are over every role and state the probe visits. The 4 left on desktop are the shell's breadcrumb (Home, Add to favourites), measured only where a run or a check that does not exist replaces the page and the probe measures the main area. They are not part of these routes. The result probe leaves out the attachment inputs that are visually hidden (`.sr-only`): their visible buttons are the targets and are measured. Before, those inputs counted 4 on every size.

## Defects found at baseline and fixed

**Access.** These changes add no role grants or business rules. Every control now follows a grant the role already has.
- **Hidden where the role has no grant** (the server refused them before):
  - Wage slips: offered without `pay.wage_run.print`.
  - The register's export, PDF and muster rolls: offered without `pay.wage_run.export`.
  - The statutory files' download: offered without `pay.stat.register.export`.
  - The Form 16 batch and its PDF: offered without `pay.stat.form16.generate`.
  - Generating files and site registers: offered without `pay.stat.register.generate`.
  - The BOCW cost form: offered without `pay.stat.bocw.manage`.
  - The rule form: offered to every reader of the rules; it needs `pay.stat.rule.configure` (the CFO's).
  - Sending a filing: now follows `pay.stat.filing.submit`.
  - Recording a challan: followed the right to prepare; it now follows `pay.stat.filing.edit`, as the server does.
- **Read-only roles told who acts.** A role that may not act is now told who does: the wage runs, a run, the checks, the board, the files, BOCW, the rules, the registers and the Form 16 batch.
- **Bonus and gratuity for a role without the salary right.** The auditor was shown *No permission* naming the wrong grant (`pay.stat.register.view`, which it holds). The page now says the amounts are shown to the roles that may see salaries.
- **The subcontractor coordinator** compiles the contractor sheets but was offered no way to start one: the form needed the wage-run options, which the role may not read. The form now offers the sites and contractors of the role's own checks (see the findings).

**Forms** (the Form floorplan). Before, every field passed `error={null}`, nothing was checked before sending, and the server's refusals appeared as one red block or nowhere. Now every form checks what the server checks before sending, shows a summary that takes the focus and links to each field, and puts the server's answers at their fields. The forms are:
- the new run, a worker's wages and the payment;
- the new check, the decision on a check, the return of a sheet;
- the challan, the generated files, the BOCW cost and a rule;
- the site registers, the bonus percentage and the gratuity.

What each form now checks:
- a site, a contractor, a first day not in the future;
- amounts in rupees, a rate not below the minimum wage, a quantity, a correction of the muster within the server's bounds and with its reason;
- the workers to pay, a payment date not after today, a bank reference;
- a note to return or hold;
- a month that has begun, a quarter, a two-letter state;
- a challan number, a payment between the challan date and today;
- a project, a cost, its source;
- a rule's state, offset, day, date and citation of at least 10 characters;
- a bonus percentage, an employee and a leaving date.

The server's answers now at their fields or in the summary:
- a wage run that overlaps another (409);
- a worker's wages changed meanwhile (409, with Reload; the next save goes through);
- a check that exists (409);
- a check sent without its sheet or documents (three fields);
- a wage sheet with bad rows (`csv.rowN`, each row said);
- a month whose payroll is not locked;
- a bonus percentage outside the Act's limits.

Every form keeps what was typed after a refusal and says it is working. Two questions are now asked on the page instead of a browser pop-up:
- **Deleting a draft run** (it was `confirm`).
- **Returning a sheet from its card** (it was `prompt`, and a short reason was dropped silently).

A file that fails is said on the page instead of `alert`: slips, the register, muster rolls, statutory files, Form 16.

**State in the address.**
- The register's dates, the board's year, tab and column, and the registers page's year and tab are kept, so a reload or a shared link keeps them.
- A value that is not good is said at its field and the last good one stays:
  - **A year that is not one** (typing "20") was sent to the server, and **the board became an error**. It is now said at the field and the board stays.
  - **A first day after the last** on the register did the same; now the register stays.
- **A filing opened from its notification** (`/payroll/compliance?id=`, the server's link) showed the current year's board. It now shows the filing's year and column, marks the filing and names it. A link to a filing that does not exist says so.

**Records that do not exist.** A wage run or a check that does not exist (404) said *No permission*. It now says *Not found* with the way back.

**Tabs and steps.**
- The wage-run list showed the five steps as a tab list whose tabs did nothing; it is now an ordered list.
- These are now keyboard tabs (arrow keys, Home, End) that name their panel: a run's steps, a worker's pay basis, the board's tabs and columns, and the registers' tabs.

**Choosing instead of typing an id.**
- The site of a labour register, the project of the BOCW cost and the employee of the gratuity were bare number fields. They are now lists where the role may read them:
  - the sites and projects come from the wage-run options;
  - the employees come from the payroll employees.
- Elsewhere the number stays, checked, with a hint.
- The quarter of the TDS file is chosen from the year's four, not typed.
- A rule's type is chosen from the server's list, not typed.

**Readability.**
- A rule's parameters are listed as `offset: 1 · day: 10`, not as raw JSON.
- The register names its scope (dates, runs, worker lines).
- A check without attendance, a run with no checks and a register without rows say so.
- A blocking variance says why Verify waits.

**Text.** 46 wage texts and 49 statutory texts were added to the English and Hindi catalogues.

**Layout.**
- Every control on the five routes is a 44 px target: the header links, the check boxes of the payment, the file inputs and the chip of a card.
- On a phone no form is pinned to the bottom, and the run's action bar is unpinned so it does not sit over the keyboard and the bottom bar.
- The cards, chips and lines use classes instead of inline styles: `WagePages.jsx` and `StatPages.jsx` lose all their literal lengths (22 and 5 in the design-literals baseline).

No wage computation, minimum-wage rule, variance rule, statutory computation, due date, approval route, lock, hold or segregation-of-duties rule changed. No server code changed.

## Findings for the module owner (not changed here)

1. **The subcontractor coordinator cannot read the site list.** The wage-run options need `pay.wage_run.view`. The page offers the sites and contractors of the role's open checks, so the first check of a new contractor or site cannot be started on the page. It needs an options read for `pay.wage_check.manage`.
2. **Bare ids remain for some roles.** The accounts manager and the CFO may not read the wage-run options, and the accounts manager may not read the payroll employees. Their site, project and employee fields stay numbers.
3. **Wage runs:** withdraw, cancel and amend are on the server but not on the page. So are the print and export of one run. The worker's dispute of an acknowledgement (`disputed`, `note`) is not offered.
4. **Contractor sheets** are entered only as a CSV file on the page; the server also takes rows.
5. **Statutory filings:** withdraw, cancel and delete are on the server but not on the page, and so is the list of filings. The quarterly TDS statement and the Form 16 items have no filing, so they stay *to file* after their file is generated.
6. **Rules:** the form sets only the offset and day of a due date and saves the rule as approved. Other parameters (the BOCW rate, the LWF months, Form 16 or 130) and confirming a rule *to confirm* are not on the page.

## Checks run

| Check | Result |
|---|---|
| `e2e/pay-p691.spec.js`, desktop, tablet and phone | 15 pass, 0 fail |
| `e2e/p691-probe.spec.js` before and after, desktop, tablet and phone | Pass (table above) |
| Existing `pay-p2401`, `pay-p2402`, `pay-p2403`, `pay-p2404` (desktop and phone) | 8 pass, 0 fail |
| `pay-p2403`, `pay-p2404`, `pay-engine-branches`, `pay-golden-ap-ts`, `tst-catalogue`, `design-literals`, `architecture`, `ui-v3`, `i18n-api`, `i18n-lint`, `i18n-words` unit tests | 54 pass, 0 fail |
| i18n coverage (Hindi 100 %) and hard-coded text (785, no growth) ratchets; E2E isolation audit (0 writes into company 1) | Pass |
| `npm run build`, scoped ESLint | Pass |
| UI page audit (`docs/erp/UI_V3_PAGE_AUDIT.md`, found by the full regression after the merge) | Regenerated: `/payroll/compliance` is now *Migrated (partly)*. The approval links have always pointed to `/payroll/compliance?id=…`; the page now opens that filing, a record view the page draws itself rather than through ObjectPage (166.6). |
| Full unit suite (`npm test`, 2,325 tests, run on `2c719f4c`; this change touches no server or shared code but the locale files) | 2,307 pass, 17 skipped, 1 fail: `bill-p626` (P629) compares a vendor invoice's creation date, stamped in UTC by the server, with the date in India, so it fails between 18:30 and 24:00 UTC whatever the change. The bill module is not touched here. |

The spec covers, at each size:
- **Valid submit:**
  - a wage run computed;
  - a worker's wages saved;
  - the payment recorded;
  - a clean sheet verified;
  - a sheet held;
  - a CSV sheet compared;
  - the ECR sent, approved and its challan recorded;
  - a BOCW cost recorded;
  - a rule added;
  - a site register and the Form 16 batch generated;
  - bonus and gratuity read.
- **Untouched draft:** a new run, a new check, a payment, a challan, a BOCW cost and a site register sent empty; a draft's delete answered *Not now*; a return answered *Not now*.
- **Negative validation:**
  - a first day in the future, and a first day after the last;
  - an amount that is not one, and a correction without its reason;
  - a bank payment without its reference;
  - a hold without its reason, and a return reason too short;
  - a year that is not one;
  - a state that is not one;
  - a payment before its challan;
  - a day of 40, and a citation too short;
  - a bonus percentage that is not one, and one below the Act.
- **Conflict and duplicate:**
  - a run that overlaps another;
  - a worker's wages changed meanwhile;
  - a check of a month that exists;
  - a check sent incomplete;
  - a sheet with a bad row;
  - a month whose payroll is not locked.
- **Restricted roles:**
  - The director is offered no new run, send, slips, export, decision, compiling, preparing or download.
  - The auditor is offered no register, no Form 16, and is told bonus amounts are hidden.
  - The server refuses the director's compute, register export, decision and filing, and the auditor's register and bonus (403).
  - Roles without the grant are refused all five routes from the menu and the direct link: EMP on all five, SUBCO, SE.

Not covered: limited connectivity. The pages use the shared query client, which these changes did not touch.

There is no new unit test: no server code changed.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH   # Node 24
npm ci && npm run build
PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js pay-p691 --trace off
P691_OUT=audit-reports/p691-p695/result PW_EXE=/opt/pw-browsers/chromium npx playwright test -c playwright.ctr.config.js p691-probe --trace off
```

## Sign-off

- **CLS visual approval: pending.** No approved page-and-device pair is recorded for these routes. CLS floorplan defaults were used, and the desktop, tablet and phone layouts are in [`result/`](result) for review.
- **Shared with siblings:**
  - The English and Hindi `wr` and `st` catalogues gain the texts above.
  - `masters.css` gains the payroll classes (`pay-*`) and a 44 px file input in `fin-masters`.
  - The E2E isolation audit counts `wageWorld` as a world with its own company.
  - `playwright.ctr.config.js` runs the new spec and probe at the three sizes.
- **Not changed:** the server, the other payroll files; no new capability was added (see the findings).
- **Next dependency:** P696 onwards (part 24.05: posting, salary transfer, payslips, full and final).
